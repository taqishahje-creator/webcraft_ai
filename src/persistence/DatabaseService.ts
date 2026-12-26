/**
 * ============================================================================
 * PATTERN : REPOSITORY  (abstraction)
 * LAYER   : Persistence
 *
 * PARTICIPANTS
 *   Repository (contract)     -> DatabaseService         (this interface)
 *   Repository implementation -> PostgresDatabaseService, InMemoryDatabaseService
 *   Clients                   -> TemplateService, AuthService, EmbedService
 *
 * INTENT: mediate between the domain and data-mapping layers with a
 * collection-like interface. Business code asks for domain objects and never
 * sees table names, indexes, SQL or the database driver.
 *
 * MANAGEMENT RULES (guide 3.5)
 *   - Data-access only: NO business rules or validation.
 *   - Returns domain objects (User, Template...), never raw documents.
 *   - Because services depend on this INTERFACE, tests can pass an in-memory fake.
 *   - If it grows, split into UserRepository + TemplateRepository.
 * ============================================================================
 */
import {
  AuthSession, Deployment, EmbeddingKind, EmbeddingMatch, EmbeddingRecord, GenerationRecord, Invitation,
  RequirementItem, RequirementsProject, Site, Template, TemplateVersion, UsageSummary, User, UserSummary,
} from "../domain/models";

export interface DatabaseService {
  /** Open the connection and prepare indexes. Call once at start-up. */
  connect(): Promise<void>;

  // ----- users -----
  findUser(id: string): Promise<User | null>;
  /** Create a user and return it with its generated id. */
  saveUser(user: Omit<User, "id"> | User): Promise<User>;
  findUserByEmail(email: string): Promise<User | null>;
  /** Remove the user and everything they own (templates, history, sites, sessions...). */
  deleteUserData(userId: string): Promise<void>;
  countUsers(): Promise<number>;
  /** Every user with activity counters, newest first (administrator view). */
  listUserSummaries(): Promise<UserSummary[]>;

  // ----- login sessions (server-side, revocable) -----
  saveAuthSession(session: Omit<AuthSession, "id">): Promise<AuthSession>;
  findAuthSessionByTokenHash(tokenHash: string): Promise<AuthSession | null>;
  touchAuthSession(id: string, lastSeenAt: Date): Promise<void>;
  deleteAuthSession(id: string): Promise<void>;
  deleteAuthSessionsForUser(userId: string): Promise<number>;
  deleteExpiredAuthSessions(now: Date): Promise<number>;

  // ----- shared rate limiting (works across server instances) -----
  /** Count one hit for `key` inside a fixed window and return the new count. */
  incrementRateLimit(key: string, windowMs: number): Promise<{ count: number; resetAt: Date }>;

  // ----- invitations -----
  saveInvitation(invitation: Omit<Invitation, "id"> | Invitation): Promise<Invitation>;
  findInvitationByTokenHash(tokenHash: string): Promise<Invitation | null>;
  listInvitations(): Promise<Invitation[]>;
  revokeInvitation(id: string): Promise<boolean>;
  consumeInvitation(id: string, acceptedUserId: string): Promise<boolean>;

  // ----- requirements projects and items -----
  saveRequirementsProject(project: Omit<RequirementsProject, "id"> | RequirementsProject): Promise<RequirementsProject>;
  findRequirementsProject(id: string): Promise<RequirementsProject | null>;
  listRequirementsProjects(ownerId: string): Promise<RequirementsProject[]>;
  deleteRequirementsProject(id: string): Promise<boolean>;
  saveRequirement(item: Omit<RequirementItem, "id"> | RequirementItem): Promise<RequirementItem>;
  findRequirement(id: string): Promise<RequirementItem | null>;
  listRequirements(projectId: string): Promise<RequirementItem[]>;
  deleteRequirement(id: string): Promise<boolean>;

  // ----- templates -----
  /** Insert (no id) or update (has id). Returns the stored template with its id. */
  saveTemplate(template: Omit<Template, "id"> | Template): Promise<Template>;
  findTemplate(id: string): Promise<Template | null>;
  listTemplatesByOwner(ownerId: string): Promise<Template[]>;
  /** Only templates that are PUBLIC and PUBLISHED. */
  queryPublicTemplates(limit?: number): Promise<Template[]>;
  /** @returns true if a template was actually deleted */
  deleteTemplate(id: string): Promise<boolean>;

  // ----- template history -----
  saveTemplateVersion(version: Omit<TemplateVersion, "id">): Promise<TemplateVersion>;
  countVersions(templateId: string): Promise<number>;

  // ----- generation history -----
  saveGeneration(record: Omit<GenerationRecord, "id">): Promise<GenerationRecord>;
  findGeneration(id: string): Promise<GenerationRecord | null>;
  listGenerations(userId: string, limit: number, offset: number): Promise<GenerationRecord[]>;
  /** Link a history row to the template it was saved as. */
  attachGenerationToTemplate(generationId: string, userId: string, templateId: string): Promise<boolean>;
  deleteGeneration(id: string, userId: string): Promise<boolean>;

  // ----- linked websites and deployments -----
  saveSite(site: Omit<Site, "id"> | Site): Promise<Site>;
  findSite(id: string): Promise<Site | null>;
  findSiteByKey(siteKey: string): Promise<Site | null>;
  findSiteByDomain(domain: string): Promise<Site | null>;
  listSites(ownerId: string): Promise<Site[]>;
  deleteSite(id: string): Promise<boolean>;
  saveDeployment(deployment: Omit<Deployment, "id"> | Deployment): Promise<Deployment>;
  findDeployment(id: string): Promise<Deployment | null>;
  listDeployments(siteId: string): Promise<Deployment[]>;
  deleteDeployment(id: string): Promise<boolean>;

  // ----- embeddings (vector search) -----
  upsertEmbedding(record: EmbeddingRecord): Promise<void>;
  /** Nearest rows by cosine similarity. TEMPLATE rows are only returned for `userId`. */
  searchEmbeddings(vector: number[], options: { kinds: EmbeddingKind[]; model: string; userId?: string; limit: number }): Promise<EmbeddingMatch[]>;
  /** content hash per ref id, used to skip re-embedding unchanged seed data. */
  listEmbeddingHashes(kind: EmbeddingKind): Promise<Map<string, string>>;
  deleteEmbedding(kind: EmbeddingKind, refId: string): Promise<void>;

  // ----- generation usage -----
  recordUsage(userId: string, inputTokens: number, outputTokens: number, credits: number): Promise<void>;
  getUsageSummary(userId: string): Promise<UsageSummary>;
}
