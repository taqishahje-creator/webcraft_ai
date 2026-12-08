/**
 * ============================================================================
 * ROLE    : EmbedService (Application Services box in the class diagram)
 * PURPOSE : Serve PUBLIC, PUBLISHED templates to third-party websites
 *           (read-only, no login required).
 *
 * Diagram operations: getPublicTemplate(), checkPublishStatus(),
 * validateOrigin(), buildEmbedResponse().
 *
 * It is a separate entry point (not wired into TemplateService) so that
 * TemplateService's fan-out stays low (guide 3.1 / God-Class risk).
 * ============================================================================
 */
import { DatabaseService } from "../persistence/DatabaseService";
import { PreviewService } from "./PreviewService";
import { Template } from "../domain/models";
import { ForbiddenError, NotFoundError } from "../domain/errors";
import { TemplateStatus, Visibility } from "../domain/enums";

export class EmbedService {
  constructor(
    private readonly db: DatabaseService,
    private readonly preview: PreviewService,
    /** Origins allowed to embed; ["*"] allows any site. */
    private readonly allowedOrigins: string[] = ["*"]
  ) {}

  /** Load a template, ensuring it is publicly visible. */
  async getPublicTemplate(id: string): Promise<Template> {
    const template = await this.db.findTemplate(id);
    if (!template) throw new NotFoundError("Template not found.");
    this.checkPublishStatus(template);
    return template;
  }

  /** @throws ForbiddenError unless the template is PUBLISHED and PUBLIC */
  checkPublishStatus(t: Template): void {
    if (t.status !== TemplateStatus.PUBLISHED || t.visibility !== Visibility.PUBLIC)
      throw new ForbiddenError("Template is not public.");
  }

  /** @throws ForbiddenError if the calling site is not on the allow-list */
  validateOrigin(origin: string | null): void {
    if (this.allowedOrigins.includes("*")) return;
    if (!origin || !this.allowedOrigins.includes(origin)) throw new ForbiddenError("Origin not allowed.");
  }

  /** Full embed flow: origin check -> load public template -> render. */
  async buildEmbedResponse(id: string, origin: string | null) {
    this.validateOrigin(origin);
    const template = await this.getPublicTemplate(id);
    return { id: template.id, title: template.title, ...this.preview.createPreview(template.specification) };
  }
}
