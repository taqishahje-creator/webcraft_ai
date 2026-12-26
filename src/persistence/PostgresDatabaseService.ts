/**
 * ============================================================================
 * PATTERN : REPOSITORY  (PostgreSQL + pgvector implementation)
 * LAYER   : Persistence
 *
 * The ONLY class that imports "pg", knows table names or writes SQL. Mapper
 * functions convert rows <-> domain objects so SQL column names never leak upward.
 * Queries are always parameterised ($1, $2...) - never string-concatenated.
 * ============================================================================
 */
import { Pool, PoolClient, QueryResultRow } from "pg";
import { DatabaseService } from "./DatabaseService";
import { EMBEDDING_DIMENSIONS, MIGRATIONS } from "./migrations";
import {
  AuthSession, Deployment, EmbeddingKind, EmbeddingMatch, EmbeddingRecord, GenerationRecord, Invitation,
  RequirementItem, RequirementsProject, Site, Template, TemplateVersion, UsageSummary, User, UserSummary,
} from "../domain/models";
import { UserRole } from "../domain/enums";
import { ValidationError } from "../domain/errors";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isUuid = (value: unknown): value is string => typeof value === "string" && UUID.test(value);
/** pgvector text format: "[0.1,0.2,...]". */
const toVector = (values: number[]) => `[${values.join(",")}]`;

export interface PostgresOptions {
  /** Maximum pooled connections. Keep small on serverless platforms. */
  maxConnections?: number;
  /** Force TLS (managed databases). Leave undefined to follow the URL's sslmode. */
  ssl?: boolean;
}

export class PostgresDatabaseService implements DatabaseService {
  private readonly pool: Pool;

  constructor(connectionString: string, options: PostgresOptions = {}) {
    this.pool = new Pool({
      connectionString,
      max: options.maxConnections ?? 5,
      connectionTimeoutMillis: 10_000,
      idleTimeoutMillis: 30_000,
      ...(options.ssl ? { ssl: { rejectUnauthorized: true } } : {}),
    });
    // An idle client failing must not crash the process.
    this.pool.on("error", (error) => console.error("[webcraft] postgres pool error:", error.message));
  }

  /** Open the pool, apply any pending migrations (under an advisory lock) and verify pgvector. */
  async connect(): Promise<void> {
    const client = await this.pool.connect();
    try {
      await client.query("SELECT pg_advisory_lock(727274)");
      await client.query("CREATE TABLE IF NOT EXISTS schema_migrations (id integer PRIMARY KEY, name text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())");
      const done = new Set((await client.query<{ id: number }>("SELECT id FROM schema_migrations")).rows.map((row) => row.id));
      for (const migration of MIGRATIONS) {
        if (done.has(migration.id)) continue;
        await this.applyMigration(client, migration.id, migration.name, migration.sql);
      }
    } finally {
      try { await client.query("SELECT pg_advisory_unlock(727274)"); } catch { /* connection already broken */ }
      client.release();
    }
  }

  private async applyMigration(client: PoolClient, id: number, name: string, sql: string): Promise<void> {
    try {
      await client.query("BEGIN");
      await client.query(sql);
      await client.query("INSERT INTO schema_migrations (id, name) VALUES ($1, $2)", [id, name]);
      await client.query("COMMIT");
      console.log(`[webcraft] applied database migration ${id}: ${name}`);
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      const message = (error as Error).message;
      if (/extension "vector"|type "vector"/i.test(message)) {
        throw new Error(`The PostgreSQL pgvector extension is required (${message}). Use the pgvector/pgvector image or enable the "vector" extension.`);
      }
      throw error;
    }
  }

  /** Close the pool (used by tests and graceful shutdown). */
  async close(): Promise<void> { await this.pool.end(); }

  private async rows<T extends QueryResultRow = QueryResultRow>(text: string, values: unknown[] = []): Promise<T[]> {
    return (await this.pool.query<T>(text, values)).rows;
  }
  private async one<T extends QueryResultRow = QueryResultRow>(text: string, values: unknown[] = []): Promise<T | null> {
    return (await this.rows<T>(text, values))[0] ?? null;
  }
  private async count(text: string, values: unknown[] = []): Promise<number> {
    return (await this.pool.query(text, values)).rowCount ?? 0;
  }

  // ------------------------------- mappers -------------------------------
  private toUser(r: any): User {
    return {
      id: r.id, name: r.name, email: r.email, role: (r.role as UserRole) ?? UserRole.STANDARD_USER,
      externalIdentityId: r.external_identity_id ?? undefined, dataRetention: "USER_CONTROLLED",
      disabledAt: r.disabled_at ?? undefined, createdAt: r.created_at,
    };
  }
  private toTemplate(r: any): Template {
    return {
      id: r.id, ownerId: r.owner_id, title: r.title, componentType: r.component_type, visibility: r.visibility,
      status: r.status, specification: r.specification, createdAt: r.created_at,
    };
  }
  private toInvitation(r: any): Invitation {
    return {
      id: r.id, email: r.email, tokenHash: r.token_hash, status: r.status, expiresAt: r.expires_at,
      createdBy: r.created_by, acceptedUserId: r.accepted_user_id ?? undefined, createdAt: r.created_at,
    };
  }
  private toProject(r: any): RequirementsProject {
    return {
      id: r.id, ownerId: r.owner_id, title: r.title, inputText: r.input_text, consentRecorded: r.consent_recorded,
      createdAt: r.created_at, updatedAt: r.updated_at,
    };
  }
  private toRequirement(r: any): RequirementItem {
    return {
      id: r.id, projectId: r.project_id, title: r.title, description: r.description, type: r.type, status: r.status,
      confidence: Number(r.confidence), uncertainty: r.uncertainty, sources: r.sources,
      storyPoints: r.story_points ?? undefined, storyPointReason: r.story_point_reason ?? undefined,
      createdAt: r.created_at, updatedAt: r.updated_at,
    };
  }
  private toAuthSession(r: any): AuthSession {
    return {
      id: r.id, userId: r.user_id, tokenHash: r.token_hash, kind: r.kind, createdAt: r.created_at,
      expiresAt: r.expires_at, lastSeenAt: r.last_seen_at, userAgent: r.user_agent ?? undefined,
    };
  }
  private toGeneration(r: any): GenerationRecord {
    return {
      id: r.id, userId: r.user_id, prompt: r.prompt, style: r.style ?? undefined, componentType: r.component_type,
      specification: r.specification, inputTokens: r.input_tokens, outputTokens: r.output_tokens,
      creditsUsed: r.credits_used, templateId: r.template_id ?? undefined, createdAt: r.created_at,
    };
  }
  private toSite(r: any): Site {
    return {
      id: r.id, ownerId: r.owner_id, domain: r.domain, siteKey: r.site_key, verificationToken: r.verification_token,
      verifiedAt: r.verified_at ?? undefined, verifiedVia: r.verified_via ?? undefined, createdAt: r.created_at,
    };
  }
  private toDeployment(r: any): Deployment {
    return {
      id: r.id, siteId: r.site_id, templateId: r.template_id, name: r.name, placement: r.placement,
      enabled: r.enabled, createdAt: r.created_at, updatedAt: r.updated_at,
    };
  }

  // ------------------------------- users -------------------------------
  async findUser(id: string): Promise<User | null> {
    if (!isUuid(id)) return null; // malformed id = not found, not a crash
    const row = await this.one("SELECT * FROM users WHERE id = $1", [id]);
    return row ? this.toUser(row) : null;
  }

  async saveUser(user: Omit<User, "id"> | User): Promise<User> {
    const email = user.email.trim().toLowerCase();
    const values = [user.name, email, user.role ?? UserRole.STANDARD_USER, user.externalIdentityId ?? null, user.createdAt, user.disabledAt ?? null];
    try {
      if ("id" in user) {
        if (!isUuid(user.id)) throw new ValidationError("User id must be a UUID.");
        const row = await this.one(
          `INSERT INTO users (id, name, email, role, external_identity_id, created_at, disabled_at) VALUES ($1,$2,$3,$4,$5,$6,$7)
           ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, email = EXCLUDED.email, role = EXCLUDED.role,
             external_identity_id = EXCLUDED.external_identity_id, disabled_at = EXCLUDED.disabled_at
           RETURNING *`, [user.id, ...values]);
        return this.toUser(row);
      }
      const row = await this.one(
        `INSERT INTO users (name, email, role, external_identity_id, created_at, disabled_at) VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`, values);
      return this.toUser(row);
    } catch (error) {
      if ((error as { code?: string }).code === "23505") throw new ValidationError("A user with this email or identity already exists.");
      throw error;
    }
  }

  async findUserByEmail(email: string): Promise<User | null> {
    const row = await this.one("SELECT * FROM users WHERE lower(email) = lower($1)", [email]);
    return row ? this.toUser(row) : null;
  }

  async countUsers(): Promise<number> {
    return Number((await this.one<{ n: string }>("SELECT count(*) AS n FROM users"))?.n ?? 0);
  }

  async listUserSummaries(): Promise<UserSummary[]> {
    const result = await this.pool.query(`
      SELECT u.*,
        (SELECT count(*) FROM templates t WHERE t.owner_id = u.id) AS designs,
        (SELECT count(*) FROM templates t WHERE t.owner_id = u.id AND t.status = 'PUBLISHED') AS published,
        (SELECT count(*) FROM sites s WHERE s.owner_id = u.id) AS sites,
        COALESCE(g.generations, 0) AS generations,
        COALESCE(g.credits_used, 0) AS credits_used,
        (SELECT max(a.created_at) FROM auth_sessions a WHERE a.user_id = u.id) AS last_sign_in
      FROM users u LEFT JOIN generation_usage g ON g.user_id = u.id
      ORDER BY u.created_at DESC`);
    return result.rows.map((r: any) => ({
      user: this.toUser(r), designs: Number(r.designs), published: Number(r.published), sites: Number(r.sites),
      generations: Number(r.generations), creditsUsed: Number(r.credits_used), lastSignInAt: r.last_sign_in ?? undefined,
    }));
  }

  /** Foreign keys use ON DELETE CASCADE, so deleting the user removes everything they own. */
  async deleteUserData(userId: string): Promise<void> {
    if (!isUuid(userId)) return;
    await this.pool.query("DELETE FROM users WHERE id = $1", [userId]);
  }

  // ------------------------- login sessions -------------------------
  async saveAuthSession(session: Omit<AuthSession, "id">): Promise<AuthSession> {
    const row = await this.one(
      `INSERT INTO auth_sessions (user_id, token_hash, kind, created_at, expires_at, last_seen_at, user_agent)
       VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
      [session.userId, session.tokenHash, session.kind, session.createdAt, session.expiresAt, session.lastSeenAt, session.userAgent ?? null]);
    return this.toAuthSession(row);
  }
  async findAuthSessionByTokenHash(tokenHash: string): Promise<AuthSession | null> {
    const row = await this.one("SELECT * FROM auth_sessions WHERE token_hash = $1", [tokenHash]);
    return row ? this.toAuthSession(row) : null;
  }
  async touchAuthSession(id: string, lastSeenAt: Date): Promise<void> {
    if (isUuid(id)) await this.pool.query("UPDATE auth_sessions SET last_seen_at = $2 WHERE id = $1", [id, lastSeenAt]);
  }
  async deleteAuthSession(id: string): Promise<void> {
    if (isUuid(id)) await this.pool.query("DELETE FROM auth_sessions WHERE id = $1", [id]);
  }
  async deleteAuthSessionsForUser(userId: string): Promise<number> {
    return isUuid(userId) ? this.count("DELETE FROM auth_sessions WHERE user_id = $1", [userId]) : 0;
  }
  async deleteExpiredAuthSessions(now: Date): Promise<number> {
    return this.count("DELETE FROM auth_sessions WHERE expires_at <= $1", [now]);
  }

  // ----------------------------- rate limiting -----------------------------
  async incrementRateLimit(key: string, windowMs: number): Promise<{ count: number; resetAt: Date }> {
    const row = await this.one<{ count: number; reset_at: Date }>(
      `INSERT INTO rate_limits (key, count, reset_at) VALUES ($1, 1, now() + make_interval(secs => $2::double precision / 1000))
       ON CONFLICT (key) DO UPDATE SET
         count = CASE WHEN rate_limits.reset_at <= now() THEN 1 ELSE rate_limits.count + 1 END,
         reset_at = CASE WHEN rate_limits.reset_at <= now() THEN now() + make_interval(secs => $2::double precision / 1000) ELSE rate_limits.reset_at END
       RETURNING count, reset_at`, [key.slice(0, 200), windowMs]);
    if (Math.random() < 0.01) void this.pool.query("DELETE FROM rate_limits WHERE reset_at < now()").catch(() => undefined);
    return { count: row!.count, resetAt: row!.reset_at };
  }

  // ----------------------------- invitations -----------------------------
  async saveInvitation(invitation: Omit<Invitation, "id"> | Invitation): Promise<Invitation> {
    const v = [invitation.email.toLowerCase(), invitation.tokenHash, invitation.status, invitation.expiresAt,
      invitation.createdBy, invitation.acceptedUserId ?? null, invitation.createdAt];
    if ("id" in invitation && isUuid(invitation.id)) {
      const row = await this.one(
        `UPDATE invitations SET email=$2, token_hash=$3, status=$4, expires_at=$5, created_by=$6, accepted_user_id=$7, created_at=$8
         WHERE id=$1 RETURNING *`, [invitation.id, ...v]);
      if (row) return this.toInvitation(row);
    }
    const row = await this.one(
      `INSERT INTO invitations (email, token_hash, status, expires_at, created_by, accepted_user_id, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`, v);
    return this.toInvitation(row);
  }
  async findInvitationByTokenHash(tokenHash: string): Promise<Invitation | null> {
    const row = await this.one("SELECT * FROM invitations WHERE token_hash = $1", [tokenHash]);
    return row ? this.toInvitation(row) : null;
  }
  async listInvitations(): Promise<Invitation[]> {
    return (await this.rows("SELECT * FROM invitations ORDER BY created_at DESC LIMIT 500")).map((r) => this.toInvitation(r));
  }
  async revokeInvitation(id: string): Promise<boolean> {
    return isUuid(id) && (await this.count("UPDATE invitations SET status = 'REVOKED' WHERE id = $1", [id])) > 0;
  }
  /** Atomic: only a PENDING invitation can be consumed, and only once. */
  async consumeInvitation(id: string, acceptedUserId: string): Promise<boolean> {
    if (!isUuid(id) || !isUuid(acceptedUserId)) return false;
    return (await this.count(
      "UPDATE invitations SET status = 'ACCEPTED', accepted_user_id = $2 WHERE id = $1 AND status = 'PENDING'", [id, acceptedUserId])) > 0;
  }

  // ------------------------- requirements -------------------------
  async saveRequirementsProject(project: Omit<RequirementsProject, "id"> | RequirementsProject): Promise<RequirementsProject> {
    const v = [project.ownerId, project.title, project.inputText, project.consentRecorded, project.createdAt, project.updatedAt];
    if ("id" in project && isUuid(project.id)) {
      const row = await this.one(
        `UPDATE requirements_projects SET owner_id=$2, title=$3, input_text=$4, consent_recorded=$5, created_at=$6, updated_at=$7
         WHERE id=$1 RETURNING *`, [project.id, ...v]);
      if (row) return this.toProject(row);
    }
    const row = await this.one(
      `INSERT INTO requirements_projects (owner_id, title, input_text, consent_recorded, created_at, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`, v);
    return this.toProject(row);
  }
  async findRequirementsProject(id: string): Promise<RequirementsProject | null> {
    if (!isUuid(id)) return null;
    const row = await this.one("SELECT * FROM requirements_projects WHERE id = $1", [id]);
    return row ? this.toProject(row) : null;
  }
  async listRequirementsProjects(ownerId: string): Promise<RequirementsProject[]> {
    if (!isUuid(ownerId)) return [];
    return (await this.rows("SELECT * FROM requirements_projects WHERE owner_id = $1 ORDER BY created_at DESC", [ownerId])).map((r) => this.toProject(r));
  }
  async deleteRequirementsProject(id: string): Promise<boolean> {
    return isUuid(id) && (await this.count("DELETE FROM requirements_projects WHERE id = $1", [id])) > 0;
  }
  async saveRequirement(item: Omit<RequirementItem, "id"> | RequirementItem): Promise<RequirementItem> {
    const v = [item.projectId, item.title, item.description, item.type, item.status, item.confidence,
      JSON.stringify(item.uncertainty), JSON.stringify(item.sources), item.storyPoints ?? null, item.storyPointReason ?? null,
      item.createdAt, item.updatedAt];
    if ("id" in item && isUuid(item.id)) {
      const row = await this.one(
        `UPDATE requirement_items SET project_id=$2, title=$3, description=$4, type=$5, status=$6, confidence=$7,
           uncertainty=$8::jsonb, sources=$9::jsonb, story_points=$10, story_point_reason=$11, created_at=$12, updated_at=$13
         WHERE id=$1 RETURNING *`, [item.id, ...v]);
      if (row) return this.toRequirement(row);
    }
    const row = await this.one(
      `INSERT INTO requirement_items (project_id, title, description, type, status, confidence, uncertainty, sources,
         story_points, story_point_reason, created_at, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8::jsonb,$9,$10,$11,$12) RETURNING *`, v);
    return this.toRequirement(row);
  }
  async findRequirement(id: string): Promise<RequirementItem | null> {
    if (!isUuid(id)) return null;
    const row = await this.one("SELECT * FROM requirement_items WHERE id = $1", [id]);
    return row ? this.toRequirement(row) : null;
  }
  async listRequirements(projectId: string): Promise<RequirementItem[]> {
    if (!isUuid(projectId)) return [];
    return (await this.rows("SELECT * FROM requirement_items WHERE project_id = $1 ORDER BY created_at, id", [projectId])).map((r) => this.toRequirement(r));
  }
  async deleteRequirement(id: string): Promise<boolean> {
    return isUuid(id) && (await this.count("DELETE FROM requirement_items WHERE id = $1", [id])) > 0;
  }

  // ------------------------------ templates ------------------------------
  async saveTemplate(template: Omit<Template, "id"> | Template): Promise<Template> {
    const v = [template.ownerId, template.title, template.componentType, template.visibility, template.status,
      JSON.stringify(template.specification), template.createdAt];
    if ("id" in template && isUuid(template.id)) {
      const row = await this.one(
        `UPDATE templates SET owner_id=$2, title=$3, component_type=$4, visibility=$5, status=$6, specification=$7::jsonb, created_at=$8
         WHERE id=$1 RETURNING *`, [template.id, ...v]);
      if (row) return this.toTemplate(row);
    }
    const row = await this.one(
      `INSERT INTO templates (owner_id, title, component_type, visibility, status, specification, created_at)
       VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7) RETURNING *`, v);
    return this.toTemplate(row);
  }
  async findTemplate(id: string): Promise<Template | null> {
    if (!isUuid(id)) return null;
    const row = await this.one("SELECT * FROM templates WHERE id = $1", [id]);
    return row ? this.toTemplate(row) : null;
  }
  async listTemplatesByOwner(ownerId: string): Promise<Template[]> {
    if (!isUuid(ownerId)) return [];
    return (await this.rows("SELECT * FROM templates WHERE owner_id = $1 ORDER BY created_at DESC", [ownerId])).map((r) => this.toTemplate(r));
  }
  async queryPublicTemplates(limit = 20): Promise<Template[]> {
    return (await this.rows(
      "SELECT * FROM templates WHERE visibility = 'PUBLIC' AND status = 'PUBLISHED' ORDER BY created_at DESC LIMIT $1",
      [Math.min(Math.max(limit, 1), 500)])).map((r) => this.toTemplate(r));
  }
  async deleteTemplate(id: string): Promise<boolean> {
    if (!isUuid(id)) return false;
    await this.pool.query("DELETE FROM embeddings WHERE kind = 'TEMPLATE' AND ref_id = $1", [id]);
    return (await this.count("DELETE FROM templates WHERE id = $1", [id])) > 0;
  }

  async saveTemplateVersion(v: Omit<TemplateVersion, "id">): Promise<TemplateVersion> {
    const row = await this.one(
      `INSERT INTO template_versions (template_id, version, specification, created_at) VALUES ($1,$2,$3::jsonb,$4) RETURNING *`,
      [v.templateId, v.version, JSON.stringify(v.specification), v.createdAt]);
    return { id: row!.id, templateId: row!.template_id, version: row!.version, specification: row!.specification, createdAt: row!.created_at };
  }
  async countVersions(templateId: string): Promise<number> {
    if (!isUuid(templateId)) return 0;
    return Number((await this.one<{ n: string }>("SELECT count(*) AS n FROM template_versions WHERE template_id = $1", [templateId]))?.n ?? 0);
  }

  // --------------------------- generation history ---------------------------
  async saveGeneration(record: Omit<GenerationRecord, "id">): Promise<GenerationRecord> {
    const row = await this.one(
      `INSERT INTO generation_history (user_id, prompt, style, component_type, specification, input_tokens, output_tokens, credits_used, template_id, created_at)
       VALUES ($1,$2,$3,$4,$5::jsonb,$6,$7,$8,$9,$10) RETURNING *`,
      [record.userId, record.prompt, record.style ?? null, record.componentType, JSON.stringify(record.specification),
        record.inputTokens, record.outputTokens, record.creditsUsed, record.templateId ?? null, record.createdAt]);
    return this.toGeneration(row);
  }
  async findGeneration(id: string): Promise<GenerationRecord | null> {
    if (!isUuid(id)) return null;
    const row = await this.one("SELECT * FROM generation_history WHERE id = $1", [id]);
    return row ? this.toGeneration(row) : null;
  }
  async listGenerations(userId: string, limit: number, offset: number): Promise<GenerationRecord[]> {
    if (!isUuid(userId)) return [];
    return (await this.rows(
      "SELECT * FROM generation_history WHERE user_id = $1 ORDER BY created_at DESC, id LIMIT $2 OFFSET $3",
      [userId, limit, offset])).map((r) => this.toGeneration(r));
  }
  async attachGenerationToTemplate(generationId: string, userId: string, templateId: string): Promise<boolean> {
    if (!isUuid(generationId) || !isUuid(userId) || !isUuid(templateId)) return false;
    return (await this.count("UPDATE generation_history SET template_id = $3 WHERE id = $1 AND user_id = $2", [generationId, userId, templateId])) > 0;
  }
  async deleteGeneration(id: string, userId: string): Promise<boolean> {
    if (!isUuid(id) || !isUuid(userId)) return false;
    return (await this.count("DELETE FROM generation_history WHERE id = $1 AND user_id = $2", [id, userId])) > 0;
  }

  // ------------------------- sites and deployments -------------------------
  async saveSite(site: Omit<Site, "id"> | Site): Promise<Site> {
    const v = [site.ownerId, site.domain, site.siteKey, site.verificationToken, site.verifiedAt ?? null, site.verifiedVia ?? null, site.createdAt];
    try {
      if ("id" in site && isUuid(site.id)) {
        const row = await this.one(
          `UPDATE sites SET owner_id=$2, domain=$3, site_key=$4, verification_token=$5, verified_at=$6, verified_via=$7, created_at=$8
           WHERE id=$1 RETURNING *`, [site.id, ...v]);
        if (row) return this.toSite(row);
      }
      const row = await this.one(
        `INSERT INTO sites (owner_id, domain, site_key, verification_token, verified_at, verified_via, created_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`, v);
      return this.toSite(row);
    } catch (error) {
      if ((error as { code?: string }).code === "23505") throw new ValidationError("This website is already linked.");
      throw error;
    }
  }
  async findSite(id: string): Promise<Site | null> {
    if (!isUuid(id)) return null;
    const row = await this.one("SELECT * FROM sites WHERE id = $1", [id]);
    return row ? this.toSite(row) : null;
  }
  async findSiteByKey(siteKey: string): Promise<Site | null> {
    const row = await this.one("SELECT * FROM sites WHERE site_key = $1", [siteKey]);
    return row ? this.toSite(row) : null;
  }
  async findSiteByDomain(domain: string): Promise<Site | null> {
    const row = await this.one("SELECT * FROM sites WHERE domain = $1", [domain]);
    return row ? this.toSite(row) : null;
  }
  async listSites(ownerId: string): Promise<Site[]> {
    if (!isUuid(ownerId)) return [];
    return (await this.rows("SELECT * FROM sites WHERE owner_id = $1 ORDER BY created_at DESC", [ownerId])).map((r) => this.toSite(r));
  }
  async deleteSite(id: string): Promise<boolean> {
    return isUuid(id) && (await this.count("DELETE FROM sites WHERE id = $1", [id])) > 0;
  }
  async saveDeployment(deployment: Omit<Deployment, "id"> | Deployment): Promise<Deployment> {
    const v = [deployment.siteId, deployment.templateId, deployment.name, JSON.stringify(deployment.placement),
      deployment.enabled, deployment.createdAt, deployment.updatedAt];
    if ("id" in deployment && isUuid(deployment.id)) {
      const row = await this.one(
        `UPDATE deployments SET site_id=$2, template_id=$3, name=$4, placement=$5::jsonb, enabled=$6, created_at=$7, updated_at=$8
         WHERE id=$1 RETURNING *`, [deployment.id, ...v]);
      if (row) return this.toDeployment(row);
    }
    const row = await this.one(
      `INSERT INTO deployments (site_id, template_id, name, placement, enabled, created_at, updated_at)
       VALUES ($1,$2,$3,$4::jsonb,$5,$6,$7) RETURNING *`, v);
    return this.toDeployment(row);
  }
  async findDeployment(id: string): Promise<Deployment | null> {
    if (!isUuid(id)) return null;
    const row = await this.one("SELECT * FROM deployments WHERE id = $1", [id]);
    return row ? this.toDeployment(row) : null;
  }
  async listDeployments(siteId: string): Promise<Deployment[]> {
    if (!isUuid(siteId)) return [];
    return (await this.rows("SELECT * FROM deployments WHERE site_id = $1 ORDER BY created_at, id", [siteId])).map((r) => this.toDeployment(r));
  }
  async deleteDeployment(id: string): Promise<boolean> {
    return isUuid(id) && (await this.count("DELETE FROM deployments WHERE id = $1", [id])) > 0;
  }

  // ------------------------------ embeddings ------------------------------
  async upsertEmbedding(record: EmbeddingRecord): Promise<void> {
    if (record.vector.length !== EMBEDDING_DIMENSIONS) {
      throw new Error(`Embedding must have ${EMBEDDING_DIMENSIONS} dimensions, got ${record.vector.length}.`);
    }
    await this.pool.query(
      `INSERT INTO embeddings (kind, ref_id, owner_id, content, content_hash, model, payload, embedding)
       VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8::vector)
       ON CONFLICT (kind, ref_id) DO UPDATE SET owner_id = EXCLUDED.owner_id, content = EXCLUDED.content,
         content_hash = EXCLUDED.content_hash, model = EXCLUDED.model, payload = EXCLUDED.payload, embedding = EXCLUDED.embedding`,
      [record.kind, record.refId, record.ownerId, record.content, record.contentHash, record.model, JSON.stringify(record.payload), toVector(record.vector)]);
  }
  async searchEmbeddings(vector: number[], options: { kinds: EmbeddingKind[]; model: string; userId?: string; limit: number }): Promise<EmbeddingMatch[]> {
    const rows = await this.rows(
      `SELECT kind, ref_id, owner_id, content, payload, 1 - (embedding <=> $1::vector) AS score
       FROM embeddings
       WHERE kind = ANY($2::text[]) AND model = $3 AND (kind = 'EXAMPLE' OR owner_id = $4::uuid)
       ORDER BY embedding <=> $1::vector LIMIT $5`,
      [toVector(vector), options.kinds, options.model, isUuid(options.userId) ? options.userId : null, options.limit]);
    return rows.map((r: any) => ({
      kind: r.kind, refId: r.ref_id, ownerId: r.owner_id, content: r.content, payload: r.payload, score: Number(r.score),
    }));
  }
  async listEmbeddingHashes(kind: EmbeddingKind): Promise<Map<string, string>> {
    const rows = await this.rows<{ ref_id: string; content_hash: string }>("SELECT ref_id, content_hash FROM embeddings WHERE kind = $1", [kind]);
    return new Map(rows.map((row) => [row.ref_id, row.content_hash]));
  }
  async deleteEmbedding(kind: EmbeddingKind, refId: string): Promise<void> {
    await this.pool.query("DELETE FROM embeddings WHERE kind = $1 AND ref_id = $2", [kind, refId]);
  }

  // ------------------------------- usage -------------------------------
  async recordUsage(userId: string, inputTokens: number, outputTokens: number, credits: number): Promise<void> {
    await this.pool.query(
      `INSERT INTO generation_usage (user_id, input_tokens, output_tokens, generations, credits_used) VALUES ($1,$2,$3,1,$4)
       ON CONFLICT (user_id) DO UPDATE SET input_tokens = generation_usage.input_tokens + EXCLUDED.input_tokens,
         output_tokens = generation_usage.output_tokens + EXCLUDED.output_tokens,
         generations = generation_usage.generations + 1,
         credits_used = generation_usage.credits_used + EXCLUDED.credits_used`,
      [userId, inputTokens, outputTokens, credits]);
  }
  async getUsageSummary(userId: string): Promise<UsageSummary> {
    const empty = { inputTokens: 0, outputTokens: 0, generations: 0, creditsUsed: 0 };
    if (!isUuid(userId)) return empty;
    const row = await this.one("SELECT * FROM generation_usage WHERE user_id = $1", [userId]);
    return row
      ? { inputTokens: Number(row.input_tokens), outputTokens: Number(row.output_tokens), generations: row.generations, creditsUsed: row.credits_used }
      : empty;
  }
}
