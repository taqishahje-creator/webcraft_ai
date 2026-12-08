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
import { Template, TemplateVersion, UsageSummary, User } from "../domain/models";
import { TemplateStatus, Visibility } from "../domain/enums";

export class MongoDatabaseService implements DatabaseService {
  private readonly client: MongoClient;
  private db!: Db; // assigned in connect()

  constructor(uri: string, private readonly dbName = "webcraft") {
    this.client = new MongoClient(uri);
  }

  /** Connect and create indexes for the queries used below. */
  async connect(): Promise<void> {
    await this.client.connect();
    this.db = this.client.db(this.dbName);
    await this.templates.createIndex({ ownerId: 1 });
    await this.templates.createIndex({ visibility: 1, status: 1 });
    await this.versions.createIndex({ templateId: 1, version: -1 });
    await this.usage.createIndex({ userId: 1 }, { unique: true });
  }

  // ----- collection accessors (the only place collection names appear) -----
  private get users(): Collection<any> { return this.db.collection("users"); }
  private get templates(): Collection<any> { return this.db.collection("templates"); }
  private get versions(): Collection<any> { return this.db.collection("template_versions"); }
  private get usage(): Collection<any> { return this.db.collection("generation_usage"); }

  // ----- mappers: raw Mongo document -> domain object -----
  private toUser(d: any): User {
    return { id: d._id.toString(), name: d.name, email: d.email, createdAt: d.createdAt };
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
