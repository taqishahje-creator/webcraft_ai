/**
 * ============================================================================
 * PATTERN : REPOSITORY  (second implementation - in-memory)
 * LAYER   : Persistence
 *
 * PURPOSE: run and test the app with NO database. It implements the exact same
 * DatabaseService contract as PostgresDatabaseService, which proves the Repository
 * pattern works: no service had to change to use it. Data is lost on restart.
 * ============================================================================
 */
import { isLocalSiteDomain } from "../domain/siteDomain";
import { DatabaseService } from "./DatabaseService";
import {
  AuthSession, Deployment, EmbeddingKind, EmbeddingMatch, EmbeddingRecord, GenerationRecord, Invitation,
  RequirementItem, RequirementsProject, Site, Template, TemplateVersion, UsageSummary, User, UserSummary,
} from "../domain/models";
import { TemplateStatus, Visibility } from "../domain/enums";
import { ValidationError } from "../domain/errors";

export class InMemoryDatabaseService implements DatabaseService {
  private users = new Map<string, User>();
  private templates = new Map<string, Template>();
  private versions: TemplateVersion[] = [];
  private usage = new Map<string, UsageSummary>();
  private invitations = new Map<string, Invitation>();
  private projects = new Map<string, RequirementsProject>();
  private requirements = new Map<string, RequirementItem>();
  private authSessions = new Map<string, AuthSession>();
  private rateLimits = new Map<string, { count: number; resetAt: number }>();
  private generations = new Map<string, GenerationRecord>();
  private sites = new Map<string, Site>();
  private deployments = new Map<string, Deployment>();
  private embeddings = new Map<string, EmbeddingRecord>();
  private nextId = 1;

  /** Ids look like "m1", "m2"... so they are easy to read in logs. */
  private newId(): string { return `m${this.nextId++}`; }

  async connect(): Promise<void> { /* nothing to connect to */ }

  async findUser(id: string): Promise<User | null> { return this.users.get(id) ?? null; }

  async saveUser(user: Omit<User, "id"> | User): Promise<User> {
    const id = "id" in user ? user.id : this.newId();
    const clash = [...this.users.values()].find((other) => other.id !== id && (other.email.toLowerCase() === user.email.toLowerCase()
      || (user.externalIdentityId && other.externalIdentityId === user.externalIdentityId)));
    if (clash) throw new ValidationError("A user with this email or identity already exists.");
    const saved: User = { ...user, id, email: user.email.toLowerCase() };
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
    for (const [id, generation] of this.generations) if (generation.userId === userId) this.generations.delete(id);
    for (const [id, session] of this.authSessions) if (session.userId === userId) this.authSessions.delete(id);
    for (const [siteId, site] of this.sites) {
      if (site.ownerId !== userId) continue;
      for (const [id, deployment] of this.deployments) if (deployment.siteId === siteId) this.deployments.delete(id);
      this.sites.delete(siteId);
    }
    for (const [key, record] of this.embeddings) if (record.ownerId === userId) this.embeddings.delete(key);
    this.users.delete(userId);
  }
  async countUsers(): Promise<number> { return this.users.size; }
  async listUserSummaries(): Promise<UserSummary[]> {
    return [...this.users.values()].map((user) => {
      const templates = [...this.templates.values()].filter((template) => template.ownerId === user.id);
      const usage = this.usage.get(user.id);
      const sessions = [...this.authSessions.values()].filter((session) => session.userId === user.id);
      return {
        user,
        designs: templates.length,
        published: templates.filter((template) => template.status === "PUBLISHED").length,
        sites: [...this.sites.values()].filter((site) => site.ownerId === user.id).length,
        generations: usage?.generations ?? 0,
        creditsUsed: usage?.creditsUsed ?? 0,
        lastSignInAt: sessions.length ? new Date(Math.max(...sessions.map((session) => session.createdAt.getTime()))) : undefined,
      };
    }).sort((a, b) => b.user.createdAt.getTime() - a.user.createdAt.getTime());
  }

  async saveAuthSession(session: Omit<AuthSession, "id">): Promise<AuthSession> {
    const saved = { ...session, id: this.newId() };
    this.authSessions.set(saved.id, saved);
    return saved;
  }
  async findAuthSessionByTokenHash(tokenHash: string): Promise<AuthSession | null> {
    return [...this.authSessions.values()].find((session) => session.tokenHash === tokenHash) ?? null;
  }
  async touchAuthSession(id: string, lastSeenAt: Date): Promise<void> {
    const session = this.authSessions.get(id);
    if (session) session.lastSeenAt = lastSeenAt;
  }
  async deleteAuthSession(id: string): Promise<void> { this.authSessions.delete(id); }
  async deleteAuthSessionsForUser(userId: string): Promise<number> {
    let removed = 0;
    for (const [id, session] of this.authSessions) if (session.userId === userId) { this.authSessions.delete(id); removed++; }
    return removed;
  }
  async deleteExpiredAuthSessions(now: Date): Promise<number> {
    let removed = 0;
    for (const [id, session] of this.authSessions) if (session.expiresAt <= now) { this.authSessions.delete(id); removed++; }
    return removed;
  }

  async incrementRateLimit(key: string, windowMs: number): Promise<{ count: number; resetAt: Date }> {
    const now = Date.now();
    const entry = this.rateLimits.get(key);
    if (!entry || entry.resetAt <= now) {
      const fresh = { count: 1, resetAt: now + windowMs };
      this.rateLimits.set(key, fresh);
      if (this.rateLimits.size > 5000) for (const [k, v] of this.rateLimits) if (v.resetAt <= now) this.rateLimits.delete(k);
      return { count: 1, resetAt: new Date(fresh.resetAt) };
    }
    entry.count += 1;
    return { count: entry.count, resetAt: new Date(entry.resetAt) };
  }

  async saveInvitation(invitation: Omit<Invitation, "id"> | Invitation): Promise<Invitation> {
    const saved = { ...invitation, email: invitation.email.toLowerCase(), id: "id" in invitation ? invitation.id : this.newId() } as Invitation;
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
    if (!invitation || invitation.status !== "PENDING") return false;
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

  async deleteTemplate(id: string): Promise<boolean> {
    for (const [depId, deployment] of this.deployments) if (deployment.templateId === id) this.deployments.delete(depId);
    this.versions = this.versions.filter((version) => version.templateId !== id);
    this.embeddings.delete(`TEMPLATE:${id}`);
    return this.templates.delete(id);
  }

  async saveTemplateVersion(v: Omit<TemplateVersion, "id">): Promise<TemplateVersion> {
    const saved: TemplateVersion = { ...v, id: this.newId() };
    this.versions.push(saved);
    return saved;
  }

  async countVersions(templateId: string): Promise<number> {
    return this.versions.filter((v) => v.templateId === templateId).length;
  }

  async saveGeneration(record: Omit<GenerationRecord, "id">): Promise<GenerationRecord> {
    const saved = { ...record, id: this.newId() };
    this.generations.set(saved.id, saved);
    return saved;
  }
  async findGeneration(id: string): Promise<GenerationRecord | null> { return this.generations.get(id) ?? null; }
  async listGenerations(userId: string, limit: number, offset: number): Promise<GenerationRecord[]> {
    return [...this.generations.values()]
      .filter((record) => record.userId === userId)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime() || Number(b.id.slice(1)) - Number(a.id.slice(1)))
      .slice(offset, offset + limit);
  }
  async attachGenerationToTemplate(generationId: string, userId: string, templateId: string): Promise<boolean> {
    const record = this.generations.get(generationId);
    if (!record || record.userId !== userId) return false;
    record.templateId = templateId;
    return true;
  }
  async deleteGeneration(id: string, userId: string): Promise<boolean> {
    const record = this.generations.get(id);
    if (!record || record.userId !== userId) return false;
    return this.generations.delete(id);
  }

  async saveSite(site: Omit<Site, "id"> | Site): Promise<Site> {
    const saved = { ...site, id: "id" in site ? site.id : this.newId() } as Site;
    const local = isLocalSiteDomain(saved.domain);
    // A real domain belongs to one account; local addresses may be linked once per account.
    if ([...this.sites.values()].some((other) => other.id !== saved.id && other.domain === saved.domain && (!local || other.ownerId === saved.ownerId))) {
      throw new ValidationError("This website is already linked.");
    }
    this.sites.set(saved.id, saved);
    return saved;
  }
  async findSite(id: string): Promise<Site | null> { return this.sites.get(id) ?? null; }
  async findSiteByKey(siteKey: string): Promise<Site | null> {
    return [...this.sites.values()].find((site) => site.siteKey === siteKey) ?? null;
  }
  async findSiteByDomain(domain: string): Promise<Site | null> {
    return [...this.sites.values()].find((site) => site.domain === domain) ?? null;
  }
  async listSites(ownerId: string): Promise<Site[]> {
    return [...this.sites.values()].filter((site) => site.ownerId === ownerId).sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  }
  async deleteSite(id: string): Promise<boolean> {
    for (const [depId, deployment] of this.deployments) if (deployment.siteId === id) this.deployments.delete(depId);
    return this.sites.delete(id);
  }
  async saveDeployment(deployment: Omit<Deployment, "id"> | Deployment): Promise<Deployment> {
    const saved = { ...deployment, id: "id" in deployment ? deployment.id : this.newId() } as Deployment;
    this.deployments.set(saved.id, saved);
    return saved;
  }
  async findDeployment(id: string): Promise<Deployment | null> { return this.deployments.get(id) ?? null; }
  async listDeployments(siteId: string): Promise<Deployment[]> {
    return [...this.deployments.values()].filter((deployment) => deployment.siteId === siteId)
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
  }
  async deleteDeployment(id: string): Promise<boolean> { return this.deployments.delete(id); }

  async upsertEmbedding(record: EmbeddingRecord): Promise<void> {
    this.embeddings.set(`${record.kind}:${record.refId}`, record);
  }
  async searchEmbeddings(vector: number[], options: { kinds: EmbeddingKind[]; model: string; userId?: string; limit: number }): Promise<EmbeddingMatch[]> {
    const dot = (a: number[], b: number[]) => a.reduce((sum, value, index) => sum + value * (b[index] ?? 0), 0);
    const norm = (a: number[]) => Math.sqrt(dot(a, a)) || 1;
    return [...this.embeddings.values()]
      .filter((record) => options.kinds.includes(record.kind) && record.model === options.model && (record.kind === "EXAMPLE" || record.ownerId === options.userId))
      .map((record) => ({
        kind: record.kind, refId: record.refId, ownerId: record.ownerId, content: record.content, payload: record.payload,
        score: dot(vector, record.vector) / (norm(vector) * norm(record.vector)),
      }))
      .sort((a, b) => b.score - a.score)
      .slice(0, options.limit);
  }
  async listEmbeddingHashes(kind: EmbeddingKind): Promise<Map<string, string>> {
    return new Map([...this.embeddings.values()].filter((record) => record.kind === kind).map((record) => [record.refId, record.contentHash]));
  }
  async deleteEmbedding(kind: EmbeddingKind, refId: string): Promise<void> { this.embeddings.delete(`${kind}:${refId}`); }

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
