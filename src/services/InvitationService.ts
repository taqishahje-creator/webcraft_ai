import { createHash, randomBytes } from "node:crypto";
import { InvitationStatus, UserRole } from "../domain/enums";
import { Invitation, RequirementItem, Session, User } from "../domain/models";
import { ForbiddenError, ValidationError } from "../domain/errors";
import { DatabaseService } from "../persistence/DatabaseService";
import { AuthService } from "./AuthService";

/** Administrator-only invitation lifecycle. */
export class InvitationService {
  constructor(private readonly db: DatabaseService, private readonly auth: AuthService) {}

  private async assertAdmin(session: Session): Promise<User> {
    const user = await this.db.findUser(session.userId);
    if (!user || user.role !== UserRole.PLATFORM_ADMIN) throw new ForbiddenError("Platform administrator access required.");
    return user;
  }

  async create(session: Session, email: string, appBaseUrl: string): Promise<{ invitation: Invitation; link: string }> {
    await this.assertAdmin(session);
    const normalized = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) throw new ValidationError("A valid invitation email is required.");
    if (await this.db.findUserByEmail(normalized)) throw new ValidationError("A user already exists for this email.");

    const token = randomBytes(32).toString("hex");
    const invitation = await this.db.saveInvitation({
      email: normalized,
      tokenHash: createHash("sha256").update(token).digest("hex"),
      status: InvitationStatus.PENDING,
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      createdBy: session.userId,
      createdAt: new Date(),
    });
    const base = appBaseUrl.replace(/\/$/, "");
    return { invitation, link: `${base}/invite/${encodeURIComponent(token)}` };
  }

  async list(session: Session): Promise<Invitation[]> {
    await this.assertAdmin(session);
    return this.db.listInvitations();
  }

  async revoke(session: Session, id: string): Promise<void> {
    await this.assertAdmin(session);
    if (!await this.db.revokeInvitation(id)) throw new ValidationError("Invitation was not found.");
  }

  async accept(token: string, name: string, externalIdentityId: string): Promise<User> {
    if (!token || typeof token !== "string") throw new ValidationError("Invitation token is required.");
    if (!name || typeof name !== "string" || name.trim().length < 2) throw new ValidationError("A display name is required.");
    const tokenHash = createHash("sha256").update(token).digest("hex");
    const invitation = await this.db.findInvitationByTokenHash(tokenHash);
    if (!invitation) throw new ValidationError("Invitation is invalid.");
    if (invitation.status !== InvitationStatus.PENDING) throw new ValidationError("Invitation is no longer pending.");
    if (invitation.expiresAt.getTime() <= Date.now()) throw new ValidationError("Invitation has expired.");

    const existing = await this.db.findUserByEmail(invitation.email);
    if (existing) throw new ValidationError("A user already exists for this invitation.");
    const user = await this.db.saveUser({
      name: name.trim(),
      email: invitation.email,
      role: UserRole.STANDARD_USER,
      externalIdentityId,
      dataRetention: "USER_CONTROLLED",
      createdAt: new Date(),
    });
    await this.db.consumeInvitation(invitation.id, user.id);
    return user;
  }

  async exportAndDelete(session: Session): Promise<{ exported: unknown; deleted: boolean }> {
    const user = await this.db.findUser(session.userId);
    if (!user) throw new ValidationError("User was not found.");
    const projects = await this.db.listRequirementsProjects(session.userId);
    const requirements: RequirementItem[] = [];
    for (const project of projects) requirements.push(...await this.db.listRequirements(project.id));
    const templates = await this.db.listTemplatesByOwner(session.userId);
    const usage = await this.db.getUsageSummary(session.userId);
    await this.db.deleteUserData(session.userId);
    return {
      exported: { user, projects, requirements, templates, usage, exportedAt: new Date().toISOString() },
      deleted: true,
    };
  }
}
