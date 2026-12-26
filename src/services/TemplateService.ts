/**
 * ============================================================================
 * PATTERN : FACADE
 * LAYER   : Application Services
 *
 * INTENT: one simple lifecycle API for templates (create / get / update /
 * delete / list / publish / unpublish). Callers do not coordinate validation,
 * authorisation, persistence, versioning or rendering themselves.
 *
 * SUBSYSTEM CLASSES COORDINATED (4 collaborators - under the guide's 5-6 limit)
 *   DatabaseService (Repository)  SchemaValidator  AuthService  PreviewService
 *
 * MANAGEMENT RULES (guide 3.1) - this is the class the guide flags as a
 * God-Class risk, so it is deliberately kept thin:
 *   - One public method = one use case; shared steps are private helpers.
 *   - No SQL here: all data access goes through DatabaseService.
 *   - EmbedService is NOT a dependency (separate read-only entry point).
 *   - If it still grows: introduce Mediator (guide P2) or split the class.
 * ============================================================================
 */
import { DatabaseService } from "../persistence/DatabaseService";
import { SchemaValidator } from "../validation/SchemaValidator";
import { PreviewService } from "./PreviewService";
import { AuthService } from "./AuthService";
import { ComponentSpec, Session, Template } from "../domain/models";
import { TemplateStatus, Visibility } from "../domain/enums";
import { NotFoundError } from "../domain/errors";

export interface CreateTemplateInput {
  title: string;
  specification: ComponentSpec;
  /** History entry this design came from; it is linked to the saved template. */
  generationId?: string;
}

/** Port to the RAG store so saved designs can inspire the owner's future generations. */
export interface TemplateIndexer {
  indexTemplate(template: Template): Promise<void>;
  removeTemplate(templateId: string): Promise<void>;
}
export interface UpdateTemplateInput { title?: string; specification?: ComponentSpec; }

export class TemplateService {
  constructor(
    private readonly db: DatabaseService,       // Repository
    private readonly validator: SchemaValidator,
    private readonly auth: AuthService,
    private readonly preview: PreviewService,
    private readonly indexer?: TemplateIndexer
  ) {}

  // ------------------------------ use cases ------------------------------

  /** Use case: save a generated spec as a new PRIVATE DRAFT and record version 1. */
  async createTemplate(session: Session, input: CreateTemplateInput): Promise<Template> {
    const draft: Omit<Template, "id"> = {
      ownerId: session.userId,
      title: String(input.title ?? "").trim(),
      componentType: input.specification?.type,
      visibility: Visibility.PRIVATE, // new templates start private...
      status: TemplateStatus.DRAFT,   // ...and unpublished
      specification: input.specification,
      createdAt: new Date(),
    };
    this.validator.validateTemplate(draft);
    const saved = await this.db.saveTemplate(draft);
    await this.snapshot(saved); // history entry
    if (input.generationId) await this.db.attachGenerationToTemplate(input.generationId, session.userId, saved.id);
    await this.indexer?.indexTemplate(saved);
    return saved;
  }

  /** Use case: fetch one template (owner, or anyone if it is public + published). */
  async getTemplate(session: Session, id: string): Promise<Template> {
    const template = await this.load(id);
    this.auth.checkPermission(session, template, "read");
    return template;
  }

  /** Use case: list the caller's own templates. */
  listTemplates(session: Session): Promise<Template[]> {
    return this.db.listTemplatesByOwner(session.userId);
  }

  /** Use case: edit title and/or specification. A new version is stored when the spec changes. */
  async updateTemplate(session: Session, id: string, input: UpdateTemplateInput): Promise<Template> {
    const current = await this.load(id);
    this.auth.checkPermission(session, current, "write");

    const updated: Template = {
      ...current,
      title: input.title?.trim() ?? current.title,
      specification: input.specification ?? current.specification,
      componentType: input.specification?.type ?? current.componentType,
    };
    this.validator.validateTemplate(updated);

    const saved = await this.db.saveTemplate(updated);
    if (input.specification) {
      await this.snapshot(saved);
      await this.indexer?.indexTemplate(saved);
    }
    return saved;
  }

  /** Use case: delete a template (owner only). */
  async deleteTemplate(session: Session, id: string): Promise<void> {
    const template = await this.load(id);
    this.auth.verifyOwnership(session, template);
    await this.db.deleteTemplate(id);
    await this.indexer?.removeTemplate(id);
  }

  /** Use case: make a template public so EmbedService can serve it. */
  publishTemplate(session: Session, id: string): Promise<Template> {
    return this.setPublication(session, id, Visibility.PUBLIC, TemplateStatus.PUBLISHED);
  }

  /** Use case: take a template offline again. */
  unpublishTemplate(session: Session, id: string): Promise<Template> {
    return this.setPublication(session, id, Visibility.PRIVATE, TemplateStatus.DRAFT);
  }

  /** Use case: render a template's current specification. */
  async previewTemplate(session: Session, id: string) {
    const template = await this.getTemplate(session, id); // includes permission check
    return this.preview.createPreview(template.specification);
  }

  // --------------------------- private helpers ---------------------------
  // Shared steps live here so each public method stays a single, readable use case.

  /** Shared by publish/unpublish: owner-only change of visibility + status. */
  private async setPublication(
    session: Session, id: string, visibility: Visibility, status: TemplateStatus
  ): Promise<Template> {
    const template = await this.load(id);
    this.auth.verifyOwnership(session, template);
    const next = { ...template, visibility, status };
    this.validator.validateTemplate(next);
    return this.db.saveTemplate(next);
  }

  /** Load by id or throw NotFoundError (the Repository itself returns null). */
  private async load(id: string): Promise<Template> {
    const template = await this.db.findTemplate(id);
    if (!template) throw new NotFoundError("Template not found.");
    return template;
  }

  /** Store the current specification as the next TemplateVersion (1, 2, 3...). */
  private async snapshot(t: Template): Promise<void> {
    const version = (await this.db.countVersions(t.id)) + 1;
    await this.db.saveTemplateVersion({
      templateId: t.id,
      version,
      specification: t.specification,
      createdAt: new Date(),
    });
  }
}
