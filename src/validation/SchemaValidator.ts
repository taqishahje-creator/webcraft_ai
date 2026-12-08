/**
 * ============================================================================
 * ROLE    : SchemaValidator (Application Services box in the class diagram)
 * PURPOSE : Central place for validation rules so no service re-implements them.
 *
 * Diagram operations: validateRequest(), validateSpecification(), validateTemplate().
 * Failures throw ValidationError (-> HTTP 400).
 *
 * FUTURE (guide P2): if rules become numerous and combinable, evolve this into
 * the Specification pattern. Not needed yet.
 * ============================================================================
 */
import { ComponentType, TemplateStatus, Visibility } from "../domain/enums";
import { ComponentSpec, Template } from "../domain/models";
import { ValidationError } from "../domain/errors";

export class SchemaValidator {
  private safeCssColor(value: string): boolean {
    return typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value);
  }

  /**
   * Validate the user's prompt. `asserts` makes TypeScript treat `prompt` as a
   * string after this call returns.
   */
  validateRequest(prompt: unknown): asserts prompt is string {
    if (typeof prompt !== "string" || prompt.trim().length < 5)
      throw new ValidationError("Prompt must be at least 5 characters.");
    if (prompt.length > 2000) throw new ValidationError("Prompt must be under 2000 characters.");
  }

  /** Validate an AI-generated (or user-edited) component specification. */
  validateSpecification(spec: ComponentSpec): void {
    if (!Object.values(ComponentType).includes(spec?.type)) throw new ValidationError("Invalid component type.");
    if (typeof spec.properties !== "object" || spec.properties === null)
      throw new ValidationError("Spec properties missing.");
    const t = spec.theme;
    if (!t?.primaryColor || !t.backgroundColor || !t.borderRadius || !t.fontFamily)
      throw new ValidationError("Theme config is incomplete.");
    if (!this.safeCssColor(t.primaryColor) || !this.safeCssColor(t.backgroundColor))
      throw new ValidationError("Theme colors contain invalid CSS.");
    if (!/^([0-9]+(?:\.[0-9]+)?(px|rem|em|%)?|0)$/i.test(t.borderRadius))
      throw new ValidationError("Theme border radius is invalid.");
    if (!/^[-a-zA-Z0-9 ,]+$/.test(t.fontFamily) || t.fontFamily.length > 100)
      throw new ValidationError("Theme font family is invalid.");
  }

  /** Validate a whole template (also validates its nested specification). */
  validateTemplate(t: Pick<Template, "title" | "specification" | "visibility" | "status">): void {
    if (!t.title?.trim()) throw new ValidationError("Template title is required.");
    if (t.title.length > 120) throw new ValidationError("Template title must be 120 characters or fewer.");
    if (!Object.values(Visibility).includes(t.visibility)) throw new ValidationError("Invalid visibility.");
    if (!Object.values(TemplateStatus).includes(t.status)) throw new ValidationError("Invalid status.");
    this.validateSpecification(t.specification);
  }
}
