/**
 * ============================================================================
 * ROLE    : SessionService - server-side login sessions
 * LAYER   : Application Services (security)
 *
 * The browser holds only a random 256-bit token in an HttpOnly cookie. The
 * database holds its SHA-256 hash, the owner and an expiry. Unlike a signed
 * stateless cookie this lets us REVOKE: logout really ends the session, and
 * deleting an account or signing out everywhere invalidates every device at once.
 * ============================================================================
 */
import { createHash, randomBytes } from "node:crypto";
import { DatabaseService } from "../persistence/DatabaseService";
import { AuthSession, Session } from "../domain/models";

const TOUCH_INTERVAL_MS = 5 * 60_000;

export class SessionService {
  constructor(
    private readonly db: DatabaseService,
    private readonly lifetimeSeconds = 8 * 60 * 60
  ) {}

  get maxAgeSeconds(): number { return this.lifetimeSeconds; }

  private hash(token: string): string { return createHash("sha256").update(token).digest("hex"); }

  /** Start a session. Returns the raw token (shown to the browser exactly once). */
  async create(userId: string, kind: AuthSession["kind"], userAgent?: string, now = new Date()): Promise<{ token: string; session: AuthSession }> {
    const token = randomBytes(32).toString("base64url");
    const session = await this.db.saveAuthSession({
      userId, kind, tokenHash: this.hash(token), createdAt: now, lastSeenAt: now,
      expiresAt: new Date(now.getTime() + this.lifetimeSeconds * 1000),
      userAgent: userAgent?.slice(0, 200),
    });
    if (Math.random() < 0.02) void this.db.deleteExpiredAuthSessions(now).catch(() => undefined);
    return { token, session };
  }

  /** Resolve a cookie token to a Session, or null if unknown, expired or malformed. */
  async verify(token: string | undefined, now = new Date()): Promise<Session | null> {
    if (!token || token.length < 32 || token.length > 128) return null;
    const session = await this.db.findAuthSessionByTokenHash(this.hash(token));
    if (!session) return null;
    if (session.expiresAt.getTime() <= now.getTime()) {
      await this.db.deleteAuthSession(session.id);
      return null;
    }
    if (now.getTime() - session.lastSeenAt.getTime() > TOUCH_INTERVAL_MS) await this.db.touchAuthSession(session.id, now);
    return { userId: session.userId, sessionId: session.id };
  }

  async revoke(token: string | undefined): Promise<void> {
    if (!token) return;
    const session = await this.db.findAuthSessionByTokenHash(this.hash(token));
    if (session) await this.db.deleteAuthSession(session.id);
  }

  /** Sign the user out on every device. */
  revokeAll(userId: string): Promise<number> { return this.db.deleteAuthSessionsForUser(userId); }
}
