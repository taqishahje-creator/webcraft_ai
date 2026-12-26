/**
 * ============================================================================
 * ROLE    : AuthService (Application Services box in the class diagram)
 * PURPOSE : Answer "who is calling?" and "may they do this?".
 *
 * Diagram operations: verifySession(), checkPermission(), verifyOwnership().
 * Data access goes through the DatabaseService (Repository) interface.
 *
 * The session lookup (cookie / JWT / NextAuth) is INJECTED as a function, so
 * this class does not depend on any particular auth library.
 * ============================================================================
 */
import { DatabaseService } from "../persistence/DatabaseService";
import { Session, Template } from "../domain/models";
import { ForbiddenError, UnauthorizedError } from "../domain/errors";

export class AuthService {
  constructor(
    private readonly db: DatabaseService,
    /** Turns a raw token into a Session, or null if invalid/expired. */
    private readonly resolveSession: (token: string | undefined) => Promise<Session | null>
  ) {}

  /**
   * Confirm the token is valid AND the user still exists.
   * @throws UnauthorizedError otherwise
   */
  async verifySession(token: string | undefined): Promise<Session> {
    const session = await this.resolveSession(token);
    if (!session) throw new UnauthorizedError("Not authenticated.");
    const user = await this.db.findUser(session.userId);
    if (!user) throw new UnauthorizedError("User no longer exists.");
    if (user.disabledAt) throw new UnauthorizedError("This account has been suspended.");
    return { ...session, role: user.role };
  }

  /** @throws ForbiddenError unless the session user owns the template */
  verifyOwnership(session: Session, template: Template): void {
    if (template.ownerId !== session.userId) throw new ForbiddenError("You do not own this template.");
  }

  /**
   * Public, published templates may be READ by anyone logged in.
   * Everything else (writes, private reads) requires ownership.
   */
  checkPermission(session: Session, template: Template, action: "read" | "write"): void {
    const isPublicRead = action === "read" && template.visibility === "PUBLIC" && template.status === "PUBLISHED";
    if (!isPublicRead) this.verifyOwnership(session, template);
  }
}
