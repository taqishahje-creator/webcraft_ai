/**
 * ============================================================================
 * ROLE    : UserAdminService - the administrator's user management
 * LAYER   : Application Services
 *
 * List users with their activity, suspend / reactivate an account (ending its
 * sessions at once) and delete an account with everything it owns. Only the
 * PLATFORM_ADMIN may call it, and the administrator account itself is protected.
 * ============================================================================
 */
import { DatabaseService } from "../persistence/DatabaseService";
import { Session, UserSummary } from "../domain/models";
import { UserRole } from "../domain/enums";
import { ForbiddenError, NotFoundError, ValidationError } from "../domain/errors";

export interface UserRow {
  id: string;
  name: string;
  email: string;
  role: string;
  status: "ACTIVE" | "SUSPENDED";
  createdAt: Date;
  lastSignInAt?: Date;
  designs: number;
  published: number;
  sites: number;
  generations: number;
  creditsUsed: number;
}

export class UserAdminService {
  constructor(private readonly db: DatabaseService) {}

  private requireAdmin(session: Session): void {
    if (session.role !== UserRole.PLATFORM_ADMIN) throw new ForbiddenError("Only the platform administrator can manage users.");
  }

  private toRow(summary: UserSummary): UserRow {
    const { user } = summary;
    return {
      id: user.id, name: user.name, email: user.email, role: user.role ?? UserRole.STANDARD_USER,
      status: user.disabledAt ? "SUSPENDED" : "ACTIVE", createdAt: user.createdAt, lastSignInAt: summary.lastSignInAt,
      designs: summary.designs, published: summary.published, sites: summary.sites,
      generations: summary.generations, creditsUsed: summary.creditsUsed,
    };
  }

  async list(session: Session): Promise<UserRow[]> {
    this.requireAdmin(session);
    return (await this.db.listUserSummaries()).map((summary) => this.toRow(summary));
  }

  private async managedUser(session: Session, userId: unknown) {
    this.requireAdmin(session);
    if (typeof userId !== "string" || !userId) throw new ValidationError("A user id is required.");
    const user = await this.db.findUser(userId);
    if (!user) throw new NotFoundError("User was not found.");
    if (user.role === UserRole.PLATFORM_ADMIN || user.id === session.userId) {
      throw new ForbiddenError("The administrator account cannot be changed here.");
    }
    return user;
  }

  /** Suspend (disabled=true) or reactivate (false). Suspending signs the user out everywhere. */
  async setDisabled(session: Session, userId: unknown, disabled: boolean): Promise<void> {
    const user = await this.managedUser(session, userId);
    await this.db.saveUser({ ...user, disabledAt: disabled ? new Date() : undefined });
    if (disabled) await this.db.deleteAuthSessionsForUser(user.id);
  }

  /** Permanently delete the user and everything they own. */
  async remove(session: Session, userId: unknown): Promise<void> {
    const user = await this.managedUser(session, userId);
    await this.db.deleteUserData(user.id);
  }
}
