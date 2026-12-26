/**
 * ============================================================================
 * ROLE    : FirebaseAuthService - verifies Google sign-in
 * LAYER   : Application Services (security)
 *
 * The browser signs in with Google through Firebase and sends the resulting ID
 * token here. This class checks the token's signature with the Firebase Admin
 * SDK, requires a VERIFIED email, and maps the Firebase identity (uid) onto our
 * own user record. Session cookies are issued by SessionService, not here.
 * ============================================================================
 */
import { existsSync, readFileSync } from "node:fs";
import { DatabaseService } from "../persistence/DatabaseService";
import { ForbiddenError, ServiceUnavailableError, UnauthorizedError } from "../domain/errors";
import { User } from "../domain/models";
import { UserRole } from "../domain/enums";

export interface VerifiedIdentity {
  uid: string;
  email: string;
  emailVerified: boolean;
  name?: string;
}

/** Port used by InvitationService so tests can fake identity verification. */
export interface IdentityVerifier {
  verifyIdToken(idToken: unknown): Promise<VerifiedIdentity>;
}

type RawVerifier = (idToken: string) => Promise<{ email?: string; uid: string; emailVerified?: boolean; name?: string }>;

export class FirebaseAuthService implements IdentityVerifier {
  private readonly configured: boolean;
  private initialization: Promise<void> | null = null;
  private verifier: RawVerifier | null = null;

  constructor(
    private readonly db: DatabaseService,
    private readonly projectId: string | undefined,
    serviceAccountJson: string | undefined,
    serviceAccountFile: string | undefined = undefined,
    /** Test seam: replace the Firebase Admin verifier. */
    verifier?: RawVerifier,
    /** true = a new verified Google account creates a new user; false = invitation only. */
    private readonly allowSignup = true
  ) {
    if (verifier) {
      this.verifier = verifier;
      this.configured = true;
    } else {
      this.configured = this.initializeAdmin(serviceAccountJson, serviceAccountFile);
    }
  }

  get isConfigured(): boolean { return this.configured; }

  private initializeAdmin(serviceAccountJson: string | undefined, serviceAccountFile: string | undefined): boolean {
    if (!serviceAccountJson && !serviceAccountFile) return false;
    try {
      let credentials: Record<string, unknown>;
      if (serviceAccountFile) {
        if (!existsSync(serviceAccountFile)) throw new Error("FIREBASE_SERVICE_ACCOUNT_FILE does not exist.");
        credentials = JSON.parse(readFileSync(serviceAccountFile, "utf8"));
      } else {
        credentials = JSON.parse(serviceAccountJson ?? "");
      }
      if (credentials.project_id && this.projectId && credentials.project_id !== this.projectId) {
        throw new Error("Firebase service-account project does not match FIREBASE_PROJECT_ID.");
      }
      this.initialization = this.initializeFirebaseModules(credentials);
      return true;
    } catch (error) {
      console.error("[webcraft] Firebase Admin configuration is invalid:", (error as Error).message);
      return false;
    }
  }

  private async initializeFirebaseModules(credentials: Record<string, unknown>): Promise<void> {
    try {
      const [{ cert, getApps, initializeApp }, { getAuth }] = await Promise.all([
        import("firebase-admin/app"),
        import("firebase-admin/auth"),
      ]);
      const app = getApps()[0] ?? initializeApp({ credential: cert(credentials), projectId: this.projectId });
      this.verifier = async (idToken: string) => {
        const decoded = await getAuth(app).verifyIdToken(idToken);
        return { email: decoded.email, uid: decoded.uid, emailVerified: decoded.email_verified, name: decoded.name };
      };
    } catch (error) {
      console.error("[webcraft] Firebase Admin modules could not be initialized:", (error as Error).message);
    }
  }

  /** Verify a Firebase ID token. Throws if invalid, unverified or Firebase is not configured. */
  async verifyIdToken(idToken: unknown): Promise<VerifiedIdentity> {
    if (!this.configured) throw new ServiceUnavailableError("Google sign-in is not configured on this server.");
    if (typeof idToken !== "string" || !idToken || idToken.length > 8192) throw new UnauthorizedError("A Google ID token is required.");
    if (this.initialization) await this.initialization;
    if (!this.verifier) throw new ServiceUnavailableError("Google sign-in could not be initialized.");
    let decoded: Awaited<ReturnType<RawVerifier>>;
    try {
      decoded = await this.verifier(idToken);
    } catch {
      throw new UnauthorizedError("Google sign-in could not be verified.");
    }
    if (!decoded.email) throw new ForbiddenError("A Google account with an email address is required.");
    if (decoded.emailVerified !== true) throw new ForbiddenError("Your Google email address is not verified.");
    return { uid: decoded.uid, email: decoded.email.toLowerCase(), emailVerified: true, name: decoded.name };
  }

  get signupOpen(): boolean { return this.allowSignup; }

  /**
   * Sign in with Google. A verified email that has no account yet becomes a new
   * STANDARD_USER (when sign-up is open). The administrator account only ever
   * signs in with its password, and suspended accounts are refused.
   */
  async signIn(idToken: unknown): Promise<{ user: User; created: boolean }> {
    const identity = await this.verifyIdToken(idToken);
    let user = await this.db.findUserByEmail(identity.email);
    if (!user) {
      if (!this.allowSignup) throw new ForbiddenError("New sign-ups are closed. Ask the administrator for an invitation.");
      const name = (identity.name?.trim() || identity.email.split("@")[0]).slice(0, 80);
      try {
        user = await this.db.saveUser({
          name, email: identity.email, role: UserRole.STANDARD_USER, externalIdentityId: identity.uid,
          dataRetention: "USER_CONTROLLED", createdAt: new Date(),
        });
        return { user, created: true };
      } catch (error) {
        // Two first sign-ins racing: the other request created the account, so continue as a normal sign-in.
        user = await this.db.findUserByEmail(identity.email);
        if (!user) throw error;
      }
    }
    if (user.role === UserRole.PLATFORM_ADMIN) throw new ForbiddenError("The administrator signs in with email and password, not Google.");
    if (user.disabledAt) throw new ForbiddenError("This account has been suspended. Contact the administrator.");
    if (user.externalIdentityId && user.externalIdentityId !== identity.uid) {
      throw new ForbiddenError("This account is linked to a different Google identity.");
    }
    if (!user.externalIdentityId) user = await this.db.saveUser({ ...user, externalIdentityId: identity.uid });
    return { user, created: false };
  }
}
