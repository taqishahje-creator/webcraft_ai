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
import { Template, TemplateVersion, UsageSummary, User } from "../domain/models";
import { TemplateStatus, Visibility } from "../domain/enums";

export class InMemoryDatabaseService implements DatabaseService {
  private users = new Map<string, User>();
  private templates = new Map<string, Template>();
  private versions: TemplateVersion[] = [];
  private usage = new Map<string, UsageSummary>();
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
