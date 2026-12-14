/**
 * ============================================================================
 * PATTERN : REPOSITORY  (second implementation - in-memory)
 * LAYER   : Persistence
 *
 * PURPOSE: run and test the app with NO database. It implements the exact same
 * DatabaseService contract as MongoDatabaseService, which proves the Repository
 * pattern works: no service had to change to use it. Data is lost on restart.
 * ============================================================================
 */
import { DatabaseService } from "./DatabaseService";
import { Invitation, RequirementItem, RequirementsProject, Template, TemplateVersion, UsageSummary, User } from "../domain/models";
import { TemplateStatus, Visibility } from "../domain/enums";

export class InMemoryDatabaseService implements DatabaseService {
  private users = new Map<string, User>();
  private templates = new Map<string, Template>();
  private versions: TemplateVersion[] = [];
  private usage = new Map<string, UsageSummary>();
  private invitations = new Map<string, Invitation>();
  private projects = new Map<string, RequirementsProject>();
  private requirements = new Map<string, RequirementItem>();
  private nextId = 1;

  /** Ids look like "m1", "m2"... so they are easy to read in logs. */
  private newId(): string { return `m${this.nextId++}`; }

  async connect(): Promise<void> { /* nothing to connect to */ }

  async findUser(id: string): Promise<User | null> { return this.users.get(id) ?? null; }

  async saveUser(user: Omit<User, "id"> | User): Promise<User> {
    const saved: User = { ...user, id: "id" in user ? user.id : this.newId() };
    this.users.set(saved.id, saved);
    return saved;
  }
  async findUserByEmail(email: string): Promise<User | null> {
    return [...this.users.values()].find((user) => user.email.toLowerCase() === email.toLowerCase()) ?? null;
  }
  async deleteUserData(userId: string): Promise<void> {
    for (const [id, template] of this.templates) if (template.ownerId === userId) this.templates.delete(id);
    for (const [id, project] of this.projects) {
      if (project.ownerId === userId) {
        for (const [requirementId, requirement] of this.requirements) if (requirement.projectId === id) this.requirements.delete(requirementId);
        this.projects.delete(id);
      }
    }
    this.usage.delete(userId);
  }

  async saveInvitation(invitation: Omit<Invitation, "id"> | Invitation): Promise<Invitation> {
    const saved = { ...invitation, id: "id" in invitation ? invitation.id : this.newId() } as Invitation;
    this.invitations.set(saved.id, saved);
    return saved;
  }
  async findInvitationByTokenHash(tokenHash: string): Promise<Invitation | null> {
    return [...this.invitations.values()].find((invitation) => invitation.tokenHash === tokenHash) ?? null;
  }
  async listInvitations(): Promise<Invitation[]> {
    return [...this.invitations.values()].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  }
  async revokeInvitation(id: string): Promise<boolean> {
    const invitation = this.invitations.get(id);
    if (!invitation) return false;
    invitation.status = "REVOKED" as Invitation["status"];
    return true;
  }
  async consumeInvitation(id: string, acceptedUserId: string): Promise<boolean> {
    const invitation = this.invitations.get(id);
    if (!invitation) return false;
    invitation.status = "ACCEPTED" as Invitation["status"];
    invitation.acceptedUserId = acceptedUserId;
    return true;
  }

  async saveRequirementsProject(project: Omit<RequirementsProject, "id"> | RequirementsProject): Promise<RequirementsProject> {
    const saved = { ...project, id: "id" in project ? project.id : this.newId() } as RequirementsProject;
    this.projects.set(saved.id, saved);
    return saved;
  }
  async findRequirementsProject(id: string): Promise<RequirementsProject | null> { return this.projects.get(id) ?? null; }
  async listRequirementsProjects(ownerId: string): Promise<RequirementsProject[]> {
    return [...this.projects.values()].filter((project) => project.ownerId === ownerId).sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  }
  async deleteRequirementsProject(id: string): Promise<boolean> {
    for (const [requirementId, requirement] of this.requirements) if (requirement.projectId === id) this.requirements.delete(requirementId);
    return this.projects.delete(id);
  }
  async saveRequirement(item: Omit<RequirementItem, "id"> | RequirementItem): Promise<RequirementItem> {
    const saved = { ...item, id: "id" in item ? item.id : this.newId() } as RequirementItem;
    this.requirements.set(saved.id, saved);
    return saved;
  }
  async findRequirement(id: string): Promise<RequirementItem | null> { return this.requirements.get(id) ?? null; }
  async listRequirements(projectId: string): Promise<RequirementItem[]> {
    return [...this.requirements.values()].filter((item) => item.projectId === projectId).sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
  }
  async deleteRequirement(id: string): Promise<boolean> { return this.requirements.delete(id); }

  async saveTemplate(t: Omit<Template, "id"> | Template): Promise<Template> {
    const saved: Template = { ...(t as Template), id: (t as Template).id ?? this.newId() };
    this.templates.set(saved.id, saved);
    return saved;
  }

  async findTemplate(id: string): Promise<Template | null> { return this.templates.get(id) ?? null; }

  async listTemplatesByOwner(ownerId: string): Promise<Template[]> {
    return [...this.templates.values()]
      .filter((t) => t.ownerId === ownerId)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  }

  async queryPublicTemplates(limit = 20): Promise<Template[]> {
    return [...this.templates.values()]
      .filter((t) => t.visibility === Visibility.PUBLIC && t.status === TemplateStatus.PUBLISHED)
      .slice(0, limit);
  }

  async deleteTemplate(id: string): Promise<boolean> { return this.templates.delete(id); }

  async saveTemplateVersion(v: Omit<TemplateVersion, "id">): Promise<TemplateVersion> {
    const saved: TemplateVersion = { ...v, id: this.newId() };
    this.versions.push(saved);
    return saved;
  }

  async countVersions(templateId: string): Promise<number> {
    return this.versions.filter((v) => v.templateId === templateId).length;
  }

  async recordUsage(userId: string, inputTokens: number, outputTokens: number, credits: number): Promise<void> {
    const current = this.usage.get(userId) ?? { inputTokens: 0, outputTokens: 0, generations: 0, creditsUsed: 0 };
    this.usage.set(userId, {
      inputTokens: current.inputTokens + inputTokens,
      outputTokens: current.outputTokens + outputTokens,
      generations: current.generations + 1,
      creditsUsed: current.creditsUsed + credits,
    });
  }

  async getUsageSummary(userId: string): Promise<UsageSummary> {
    return this.usage.get(userId) ?? { inputTokens: 0, outputTokens: 0, generations: 0, creditsUsed: 0 };
  }
}
