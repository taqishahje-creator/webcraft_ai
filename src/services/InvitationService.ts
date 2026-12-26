import { createHash, randomBytes } from "node:crypto";
import { InvitationStatus, UserRole } from "../domain/enums";
import { Invitation, RequirementItem, Session, User } from "../domain/models";
import { ForbiddenError, ValidationError } from "../domain/errors";
import { DatabaseService } from "../persistence/DatabaseService";
import { EmailService } from "./EmailService";
import { IdentityVerifier } from "./FirebaseAuthService";

const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));

export interface CreatedInvitation {
  invitation: Invitation;
  /** Single-use link. Shown to the administrator, who can share it if email is not configured. */
  link: string;
  /** True only when a real email provider accepted the message. */
  emailSent: boolean;
}

/** Administrator-only invitation lifecycle; accounts exist only through invitations. */
export class InvitationService {
  constructor(
    private readonly db: DatabaseService,
    private readonly emails: EmailService,
    private readonly identity: IdentityVerifier
  ) {}

  private async assertAdmin(session: Session): Promise<User> {
    const user = await this.db.findUser(session.userId);
    if (!user || user.role !== UserRole.PLATFORM_ADMIN) throw new ForbiddenError("Platform administrator access required.");
    return user;
  }

  private hashToken(token: string): string { return createHash("sha256").update(token).digest("hex"); }

  async create(session: Session, email: unknown, appBaseUrl: string): Promise<CreatedInvitation> {
    await this.assertAdmin(session);
    if (typeof email !== "string") throw new ValidationError("A valid invitation email is required.");
    const normalized = email.trim().toLowerCase();
    if (normalized.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) throw new ValidationError("A valid invitation email is required.");
    if (await this.db.findUserByEmail(normalized)) throw new ValidationError("A user already exists for this email.");

    const token = randomBytes(32).toString("hex");
    const invitation = await this.db.saveInvitation({
      email: normalized,
      tokenHash: this.hashToken(token),
      status: InvitationStatus.PENDING,
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      createdBy: session.userId,
      createdAt: new Date(),
    });
    const link = `${appBaseUrl.replace(/\/$/, "")}/invite/${encodeURIComponent(token)}`;

    let emailSent = false;
    try {
      await this.emails.send({
        to: normalized,
        subject: "You are invited to WebCraft AI",
        text: `You have been invited to WebCraft AI.\n\nAccept your invitation (valid for 7 days):\n${link}\n\nSign in with the Google account for ${normalized}.`,
        html: `<p>You have been invited to <b>WebCraft AI</b>.</p><p><a href="${escapeHtml(link)}">Accept your invitation</a> (valid for 7 days).</p><p>Sign in with the Google account for ${escapeHtml(normalized)}.</p>`,
      });
      emailSent = this.emails.delivers;
    } catch (error) {
      console.error("[webcraft] invitation email failed:", (error as Error).message);
    }
    return { invitation, link, emailSent };
  }

  async list(session: Session): Promise<Invitation[]> {
    await this.assertAdmin(session);
    // The token hash is an internal detail and is never sent to the browser.
    return (await this.db.listInvitations()).map((invitation) => ({ ...invitation, tokenHash: "" }));
  }

  async revoke(session: Session, id: string): Promise<void> {
    await this.assertAdmin(session);
    if (!await this.db.revokeInvitation(id)) throw new ValidationError("Invitation was not found.");
  }

  /** Public: let the invitee see which Google account the invitation expects. */
  async preview(token: unknown): Promise<{ email: string; expiresAt: Date }> {
    const invitation = await this.pendingInvitation(token);
    return { email: invitation.email, expiresAt: invitation.expiresAt };
  }

  private async pendingInvitation(token: unknown): Promise<Invitation> {
    if (typeof token !== "string" || token.length < 16 || token.length > 200) throw new ValidationError("Invitation is invalid.");
    const invitation = await this.db.findInvitationByTokenHash(this.hashToken(token));
    if (!invitation) throw new ValidationError("Invitation is invalid.");
    if (invitation.status !== InvitationStatus.PENDING) throw new ValidationError("Invitation is no longer pending.");
    if (invitation.expiresAt.getTime() <= Date.now()) throw new ValidationError("Invitation has expired.");
    return invitation;
  }

  /**
   * Redeem an invitation. The caller must prove, with a verified Google ID token,
   * that they own the invited email address; the Google uid becomes the account's
   * identity. A leaked link alone is therefore not enough to take the account.
   */
  async accept(token: unknown, idToken: unknown, displayName?: unknown): Promise<User> {
    const invitation = await this.pendingInvitation(token);
    const identity = await this.identity.verifyIdToken(idToken);
    if (identity.email !== invitation.email.toLowerCase()) {
      throw new ForbiddenError(`This invitation is for ${invitation.email}. Sign in with that Google account.`);
    }
    if (await this.db.findUserByEmail(invitation.email)) throw new ValidationError("A user already exists for this invitation.");

    const name = (typeof displayName === "string" && displayName.trim().length >= 2 ? displayName.trim() : identity.name ?? invitation.email.split("@")[0]).slice(0, 80);
    const user = await this.db.saveUser({
      name, email: invitation.email, role: UserRole.STANDARD_USER, externalIdentityId: identity.uid,
      dataRetention: "USER_CONTROLLED", createdAt: new Date(),
    });
    if (!await this.db.consumeInvitation(invitation.id, user.id)) {
      await this.db.deleteUserData(user.id); // lost a race with another redemption
      throw new ValidationError("Invitation is no longer pending.");
    }
    return user;
  }

  async exportAndDelete(session: Session): Promise<{ exported: unknown; deleted: boolean }> {
    const user = await this.db.findUser(session.userId);
    if (!user) throw new ValidationError("User was not found.");
    if (user.role === UserRole.PLATFORM_ADMIN) throw new ForbiddenError("The platform administrator account cannot be deleted from the app.");
    const projects = await this.db.listRequirementsProjects(session.userId);
    const requirements: RequirementItem[] = [];
    for (const project of projects) requirements.push(...await this.db.listRequirements(project.id));
    const templates = await this.db.listTemplatesByOwner(session.userId);
    const usage = await this.db.getUsageSummary(session.userId);
    const history = await this.db.listGenerations(session.userId, 1000, 0);
    const sites = await this.db.listSites(session.userId);
    const deployments = [];
    for (const site of sites) deployments.push(...await this.db.listDeployments(site.id));
    await this.db.deleteUserData(session.userId);
    return {
      exported: { user, projects, requirements, templates, history, sites: sites.map((site) => ({ ...site, verificationToken: undefined })), deployments, usage, exportedAt: new Date().toISOString() },
      deleted: true,
    };
  }
}
