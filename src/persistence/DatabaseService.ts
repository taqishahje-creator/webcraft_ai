/**
 * ============================================================================
 * PATTERN : REPOSITORY  (abstraction)
 * LAYER   : Persistence
 *
 * PARTICIPANTS
 *   Repository (contract)     -> DatabaseService         (this interface)
 *   Repository implementation -> MongoDatabaseService
 *   Clients                   -> TemplateService, AuthService, EmbedService
 *
 * INTENT: mediate between the domain and data-mapping layers with a
 * collection-like interface. Business code asks for domain objects and never
 * sees collection names, indexes, queries or the MongoDB driver.
 *
 * MANAGEMENT RULES (guide 3.5)
 *   - Data-access only: NO business rules or validation.
 *   - Returns domain objects (User, Template...), never raw documents.
 *   - Because services depend on this INTERFACE, tests can pass an in-memory fake.
 *   - If it grows, split into UserRepository + TemplateRepository.
 * ============================================================================
 */
import { Invitation, RequirementItem, RequirementsProject, Template, TemplateVersion, UsageSummary, User } from "../domain/models";

export interface DatabaseService {
  /** Open the connection and prepare indexes. Call once at start-up. */
  connect(): Promise<void>;

  // ----- users -----
  findUser(id: string): Promise<User | null>;
  /** Create a user and return it with its generated id. */
  saveUser(user: Omit<User, "id"> | User): Promise<User>;
  findUserByEmail(email: string): Promise<User | null>;
  deleteUserData(userId: string): Promise<void>;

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

  // ----- generation usage -----
  recordUsage(userId: string, inputTokens: number, outputTokens: number, credits: number): Promise<void>;
  getUsageSummary(userId: string): Promise<UsageSummary>;
}
