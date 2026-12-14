/**
 * ============================================================================
 * PATTERN : REPOSITORY  (MongoDB implementation)
 * LAYER   : Persistence
 *
 * The ONLY class that imports "mongodb", knows collection names, ObjectId, or
 * writes queries. Private mapper methods convert raw documents <-> domain
 * objects so ObjectId never leaks upward.
 * ============================================================================
 */
import { Collection, Db, MongoClient, ObjectId } from "mongodb";
import { DatabaseService } from "./DatabaseService";
import { Invitation, RequirementItem, RequirementsProject, Template, TemplateVersion, UsageSummary, User } from "../domain/models";
import { TemplateStatus, UserRole, Visibility } from "../domain/enums";

export class MongoDatabaseService implements DatabaseService {
  private readonly client: MongoClient;
  private db!: Db; // assigned in connect()

  constructor(uri: string, private readonly dbName = "webcraft") {
    this.client = new MongoClient(uri, {
      serverSelectionTimeoutMS: 10_000,
      connectTimeoutMS: 10_000,
    });
  }

  /** Connect and create indexes for the queries used below. */
  async connect(): Promise<void> {
    await this.client.connect();
    this.db = this.client.db(this.dbName);
    await this.templates.createIndex({ ownerId: 1 });
    await this.templates.createIndex({ visibility: 1, status: 1 });
    await this.versions.createIndex({ templateId: 1, version: -1 });
    await this.usage.createIndex({ userId: 1 }, { unique: true });
    await this.invitations.createIndex({ tokenHash: 1 }, { unique: true });
    await this.invitations.createIndex({ email: 1 });
    await this.requirementsProjects.createIndex({ ownerId: 1 });
    await this.requirementItems.createIndex({ projectId: 1 });
  }

  // ----- collection accessors (the only place collection names appear) -----
  private get users(): Collection<any> { return this.db.collection("users"); }
  private get templates(): Collection<any> { return this.db.collection("templates"); }
  private get versions(): Collection<any> { return this.db.collection("template_versions"); }
  private get usage(): Collection<any> { return this.db.collection("generation_usage"); }
  private get invitations(): Collection<any> { return this.db.collection("invitations"); }
  private get requirementsProjects(): Collection<any> { return this.db.collection("requirements_projects"); }
  private get requirementItems(): Collection<any> { return this.db.collection("requirement_items"); }

  // ----- mappers: raw Mongo document -> domain object -----
  private toUser(d: any): User {
    return {
      id: d._id.toString(),
      name: d.name,
      email: d.email,
      role: d.role ?? UserRole.STANDARD_USER,
      externalIdentityId: d.externalIdentityId,
      dataRetention: d.dataRetention ?? "USER_CONTROLLED",
      createdAt: d.createdAt,
    };
  }
  private toTemplate(d: any): Template {
    const { _id, ownerId, ...rest } = d;
    return { id: _id.toString(), ownerId: ownerId.toString(), ...rest };
  }
  private toVersion(d: any): TemplateVersion {
    const { _id, templateId, ...rest } = d;
    return { id: _id.toString(), templateId: templateId.toString(), ...rest };
  }

  // ------------------------------- users -------------------------------
  async findUser(id: string): Promise<User | null> {
    if (!ObjectId.isValid(id)) return null; // malformed id = not found, not a crash
    const doc = await this.users.findOne({ _id: new ObjectId(id) });
    return doc ? this.toUser(doc) : null;
  }

  async saveUser(user: Omit<User, "id"> | User): Promise<User> {
    if ("id" in user) {
      const { id, ...fields } = user;
      const _id = new ObjectId(id);
      await this.users.replaceOne({ _id }, fields, { upsert: true });
      return { ...user };
    }
    const result = await this.users.insertOne({ ...user });
    return { ...user, id: result.insertedId.toString() };
  }

    async findUserByEmail(email: string): Promise<User | null> {
      const doc = await this.users.findOne({ email: email.toLowerCase() });
      return doc ? this.toUser(doc) : null;
    }

    async deleteUserData(userId: string): Promise<void> {
      const ownedTemplates = await this.templates.find({ ownerId: new ObjectId(userId) }).toArray();
      const ownedTemplateIds = ownedTemplates.map((template) => template._id);
      await this.templates.deleteMany({ ownerId: new ObjectId(userId) });
      if (ownedTemplateIds.length) await this.versions.deleteMany({ templateId: { $in: ownedTemplateIds } });
      await this.usage.deleteMany({ userId });
      const projects = await this.requirementsProjects.find({ ownerId: new ObjectId(userId) }).toArray();
      const projectIds = projects.map((project) => project._id);
      await this.requirementItems.deleteMany({ projectId: { $in: projectIds } });
      await this.requirementsProjects.deleteMany({ ownerId: new ObjectId(userId) });
      await this.users.deleteOne({ _id: new ObjectId(userId) });
    }

    private toInvitation(d: any): Invitation {
      return { ...d, id: d._id.toString(), createdBy: d.createdBy.toString(), acceptedUserId: d.acceptedUserId?.toString() };
    }

    async saveInvitation(invitation: Omit<Invitation, "id"> | Invitation): Promise<Invitation> {
      const { id, createdBy, acceptedUserId, ...rest } = invitation as Invitation;
      const doc = { ...rest, email: rest.email.toLowerCase(), createdBy: new ObjectId(createdBy), ...(acceptedUserId ? { acceptedUserId: new ObjectId(acceptedUserId) } : {}) };
      if (id) {
        await this.invitations.replaceOne({ _id: new ObjectId(id) }, doc);
        return { ...(invitation as Invitation) };
      }
      const result = await this.invitations.insertOne(doc);
      return { ...(invitation as Omit<Invitation, "id">), id: result.insertedId.toString() };
    }

    async findInvitationByTokenHash(tokenHash: string): Promise<Invitation | null> {
      const doc = await this.invitations.findOne({ tokenHash });
      return doc ? this.toInvitation(doc) : null;
    }

    async listInvitations(): Promise<Invitation[]> {
      const docs = await this.invitations.find({}).sort({ createdAt: -1 }).toArray();
      return docs.map((doc) => this.toInvitation(doc));
    }

    async revokeInvitation(id: string): Promise<boolean> {
      const result = await this.invitations.updateOne({ _id: new ObjectId(id) }, { $set: { status: "REVOKED" } });
      return result.modifiedCount === 1;
    }

    async consumeInvitation(id: string, acceptedUserId: string): Promise<boolean> {
      const result = await this.invitations.updateOne(
        { _id: new ObjectId(id), status: "PENDING" },
        { $set: { status: "ACCEPTED", acceptedUserId: new ObjectId(acceptedUserId) } }
      );
      return result.modifiedCount === 1;
    }

    private toRequirementsProject(d: any): RequirementsProject {
      return { ...d, id: d._id.toString(), ownerId: d.ownerId.toString() };
    }

    private toRequirement(d: any): RequirementItem {
      return { ...d, id: d._id.toString(), projectId: d.projectId.toString() };
    }

    async saveRequirementsProject(project: Omit<RequirementsProject, "id"> | RequirementsProject): Promise<RequirementsProject> {
      const { id, ownerId, ...rest } = project as RequirementsProject;
      const doc = { ...rest, ownerId: new ObjectId(ownerId) };
      if (id) {
        await this.requirementsProjects.replaceOne({ _id: new ObjectId(id) }, doc);
        return { ...(project as RequirementsProject) };
      }
      const result = await this.requirementsProjects.insertOne(doc);
      return { ...(project as Omit<RequirementsProject, "id">), id: result.insertedId.toString() };
    }

    async findRequirementsProject(id: string): Promise<RequirementsProject | null> {
      if (!ObjectId.isValid(id)) return null;
      const doc = await this.requirementsProjects.findOne({ _id: new ObjectId(id) });
      return doc ? this.toRequirementsProject(doc) : null;
    }

    async listRequirementsProjects(ownerId: string): Promise<RequirementsProject[]> {
      const docs = await this.requirementsProjects.find({ ownerId: new ObjectId(ownerId) }).sort({ createdAt: -1 }).toArray();
      return docs.map((doc) => this.toRequirementsProject(doc));
    }

    async deleteRequirementsProject(id: string): Promise<boolean> {
      if (!ObjectId.isValid(id)) return false;
      const _id = new ObjectId(id);
      await this.requirementItems.deleteMany({ projectId: _id });
      const result = await this.requirementsProjects.deleteOne({ _id });
      return result.deletedCount === 1;
    }

    async saveRequirement(item: Omit<RequirementItem, "id"> | RequirementItem): Promise<RequirementItem> {
      const { id, projectId, ...rest } = item as RequirementItem;
      const doc = { ...rest, projectId: new ObjectId(projectId) };
      if (id) {
        await this.requirementItems.replaceOne({ _id: new ObjectId(id) }, doc);
        return { ...(item as RequirementItem) };
      }
      const result = await this.requirementItems.insertOne(doc);
      return { ...(item as Omit<RequirementItem, "id">), id: result.insertedId.toString() };
    }

    async findRequirement(id: string): Promise<RequirementItem | null> {
      if (!ObjectId.isValid(id)) return null;
      const doc = await this.requirementItems.findOne({ _id: new ObjectId(id) });
      return doc ? this.toRequirement(doc) : null;
    }

    async listRequirements(projectId: string): Promise<RequirementItem[]> {
      if (!ObjectId.isValid(projectId)) return [];
      const docs = await this.requirementItems.find({ projectId: new ObjectId(projectId) }).sort({ createdAt: 1 }).toArray();
      return docs.map((doc) => this.toRequirement(doc));
    }

    async deleteRequirement(id: string): Promise<boolean> {
      if (!ObjectId.isValid(id)) return false;
      const result = await this.requirementItems.deleteMany({ _id: new ObjectId(id) });
      return result.deletedCount === 1;
    }

  // ----------------------------- templates -----------------------------
  async saveTemplate(t: Omit<Template, "id"> | Template): Promise<Template> {
    const { id, ownerId, ...rest } = t as Template;
    const doc = { ...rest, ownerId: new ObjectId(ownerId) }; // domain string -> ObjectId

    if (id) {
      // Update path: replace the existing document.
      await this.templates.replaceOne({ _id: new ObjectId(id) }, doc);
      return { ...(t as Template) };
    }
    // Insert path: Mongo generates the id.
    const result = await this.templates.insertOne(doc);
    return { ...(t as Omit<Template, "id">), id: result.insertedId.toString() };
  }

  async findTemplate(id: string): Promise<Template | null> {
    if (!ObjectId.isValid(id)) return null;
    const doc = await this.templates.findOne({ _id: new ObjectId(id) });
    return doc ? this.toTemplate(doc) : null;
  }

  async listTemplatesByOwner(ownerId: string): Promise<Template[]> {
    const docs = await this.templates.find({ ownerId: new ObjectId(ownerId) }).sort({ createdAt: -1 }).toArray();
    return docs.map((d) => this.toTemplate(d));
  }

  async queryPublicTemplates(limit = 20): Promise<Template[]> {
    const docs = await this.templates
      .find({ visibility: Visibility.PUBLIC, status: TemplateStatus.PUBLISHED })
      .sort({ createdAt: -1 })
      .limit(limit)
      .toArray();
    return docs.map((d) => this.toTemplate(d));
  }

  async deleteTemplate(id: string): Promise<boolean> {
    const result = await this.templates.deleteOne({ _id: new ObjectId(id) });
    return result.deletedCount === 1;
  }

  // ------------------------- template history --------------------------
  async saveTemplateVersion(v: Omit<TemplateVersion, "id">): Promise<TemplateVersion> {
    const result = await this.versions.insertOne({ ...v, templateId: new ObjectId(v.templateId) });
    return { ...v, id: result.insertedId.toString() };
  }

  countVersions(templateId: string): Promise<number> {
    return this.versions.countDocuments({ templateId: new ObjectId(templateId) });
  }

  async recordUsage(userId: string, inputTokens: number, outputTokens: number, credits: number): Promise<void> {
    await this.usage.updateOne(
      { userId },
      { $inc: { inputTokens, outputTokens, generations: 1, creditsUsed: credits } },
      { upsert: true }
    );
  }

  async getUsageSummary(userId: string): Promise<UsageSummary> {
    const row = await this.usage.findOne({ userId });
    return {
      inputTokens: row?.inputTokens ?? 0,
      outputTokens: row?.outputTokens ?? 0,
      generations: row?.generations ?? 0,
      creditsUsed: row?.creditsUsed ?? 0,
    };
  }
}
