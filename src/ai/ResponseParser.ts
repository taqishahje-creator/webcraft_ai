/**
 * ============================================================================
 * ROLE    : Pipeline step "ResponseParser" (see AI Generation Pipeline box)
 * LAYER   : AI Generation Pipeline
 *
 * RESPONSIBILITIES (diagram operations)
 *   parseResponse()   -> raw model text  -> JavaScript value
 *   normalizeOutput() -> loose value     -> strict, complete ComponentSpec
 *
 * WHY separate from the provider: parsing/normalising is business logic. The
 * Adapter (GeminiProvider) must stay thin, so this work lives here.
 * ============================================================================
 */
import { ComponentType } from "../domain/enums";
import { ComponentSpec, ThemeConfig } from "../domain/models";
import { ParseError } from "../domain/errors";

/** Fallback theme used for any token the model forgot to return. */
const DEFAULT_THEME: ThemeConfig = {
  primaryColor: "#2563eb",
  backgroundColor: "#ffffff",
  borderRadius: "8px",
  fontFamily: "Inter, sans-serif",
};

export class ResponseParser {
  /**
   * Parse the model's text as JSON. Models sometimes wrap JSON in ```json fences,
   * so those are stripped first.
   * @throws ParseError if the text is not valid JSON
   */
  parseResponse(raw: string): unknown {
    const cleaned = raw.replace(/```json|```/g, "").trim();
    try {
      return JSON.parse(cleaned);
    } catch {
      throw new ParseError("Model returned invalid JSON");
    }
  }

  /**
   * Convert loosely-typed model output into a safe ComponentSpec:
   *  - `type` is forced to the router's decision (the model is not trusted for it)
   *  - missing `properties` become an empty object
   *  - missing theme tokens are filled from DEFAULT_THEME
   * @throws ParseError if the value is not an object
   */
  normalizeOutput(data: any, expectedType: ComponentType): ComponentSpec {
    if (!data || typeof data !== "object") throw new ParseError("Model output is not an object");
    return {
      type: expectedType,
      properties: data.properties && typeof data.properties === "object" ? data.properties : {},
      theme: { ...DEFAULT_THEME, ...(data.theme ?? {}) },
    };
  }
}
