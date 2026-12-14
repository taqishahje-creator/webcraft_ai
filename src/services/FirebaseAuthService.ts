import { existsSync, readFileSync } from "node:fs";
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { DatabaseService } from "../persistence/DatabaseService";
import { ForbiddenError, ServiceUnavailableError, UnauthorizedError } from "../domain/errors";
import { Session, User } from "../domain/models";

interface FirebaseAdminApp {
  name: string;
}

interface FirebaseSessionClaims {
  sub: "firebase";
  userId: string;
  uid: string;
  exp: number;
}

/** Verifies Firebase ID tokens and creates WebCraft's own server-signed session. */
export class FirebaseAuthService {
  private readonly app: FirebaseAdminApp | null;
  private initializationPromise: Promise<void> | null = null;
  private authVerifier: ((idToken: string) => Promise<{ email?: string; uid: string }>) | null = null;
  private readonly sessionSecret: string;
  private readonly lifetimeSeconds = 8 * 60 * 60;

  constructor(
    private readonly db: DatabaseService,
    private readonly projectId: string | undefined,
    serviceAccountJson: string | undefined,
    serviceAccountFile: string | undefined = undefined,
    sessionSecret = process.env.ADMIN_SESSION_SECRET ?? ""
  ) {
    this.sessionSecret = sessionSecret;
    this.app = this.initializeAdmin(serviceAccountJson, serviceAccountFile);
  }

  private initializeAdmin(serviceAccountJson: string | undefined, serviceAccountFile: string | undefined): FirebaseAdminApp | null {
    if (!serviceAccountJson && !serviceAccountFile) return null;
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
      this.initializationPromise = this.initializeFirebaseModules(credentials);
      return { name: "__firebase_admin_deferred__" };
    } catch (error) {
      console.error("[webcraft] Firebase Admin configuration is invalid:", (error as Error).message);
      return null;
    }
  }

  private async initializeFirebaseModules(credentials: Record<string, unknown>): Promise<void> {
    try {
      const [{ cert, getApps, initializeApp }, { getAuth }] = await Promise.all([
        import("firebase-admin/app"),
        import("firebase-admin/auth"),
      ]);
      const app = getApps()[0] ?? initializeApp({
        credential: cert(credentials),
        projectId: this.projectId,
      });
      this.authVerifier = async (idToken: string) => {
        const decoded = await getAuth(app).verifyIdToken(idToken);
        return { email: decoded.email, uid: decoded.uid };
      };
    } catch (error) {
      console.error("[webcraft] Firebase Admin modules could not be initialized:", (error as Error).message);
    }
  }

  async createSession(idToken: unknown): Promise<{ token: string; user: User }> {
    if (!this.app) throw new ServiceUnavailableError("Firebase server authentication is not configured.");
    if (typeof idToken !== "string" || !idToken) throw new UnauthorizedError("A Firebase ID token is required.");
    if (this.initializationPromise) await this.initializationPromise;
    if (!this.authVerifier) throw new ServiceUnavailableError("Firebase server authentication could not be initialized.");
    let decoded: { email?: string; uid: string };
    try {
      decoded = await this.authVerifier(idToken);
    } catch {
      throw new UnauthorizedError("Firebase sign-in could not be verified.");
    }
    if (!decoded.email) throw new ForbiddenError("A verified email address is required.");

    const users = await this.db.findUserByEmail(decoded.email);
    if (!users) throw new ForbiddenError("This Google account has not been invited.");

    if (users.externalIdentityId && users.externalIdentityId !== decoded.uid) {
      throw new ForbiddenError("This account is linked to a different Firebase identity.");
    }
    if (!users.externalIdentityId) {
      await this.db.saveUser({ ...users, externalIdentityId: decoded.uid });
    }

    const claims: FirebaseSessionClaims = {
      sub: "firebase",
      userId: users.id,
      uid: decoded.uid,
      exp: Math.floor(Date.now() / 1000) + this.lifetimeSeconds,
    };
    const payload = Buffer.from(JSON.stringify(claims)).toString("base64url");
    return { token: `${payload}.${this.sign(payload)}`, user: users };
  }

  async verifySession(token: string | undefined): Promise<Session | null> {
    if (!token || this.sessionSecret.length < 32) return null;
    const [payload, signature, extra] = token.split(".");
    if (!payload || !signature || extra !== undefined) return null;
    if (!this.constantTimeEqual(signature, this.sign(payload))) return null;
    try {
      const claims = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as Partial<FirebaseSessionClaims>;
      if (claims.sub !== "firebase" || typeof claims.userId !== "string" || typeof claims.uid !== "string" || typeof claims.exp !== "number") return null;
      if (claims.exp <= Math.floor(Date.now() / 1000)) return null;
      const user = await this.db.findUser(claims.userId);
      if (!user || user.externalIdentityId !== claims.uid) return null;
      return { userId: claims.userId };
    } catch {
      return null;
    }
  }

  private sign(payload: string): string {
    return createHmac("sha256", this.sessionSecret).update(payload).digest("base64url");
  }

  private constantTimeEqual(left: string, right: string): boolean {
    const leftHash = createHash("sha256").update(left).digest();
    const rightHash = createHash("sha256").update(right).digest();
    return timingSafeEqual(leftHash, rightHash);
  }
}
