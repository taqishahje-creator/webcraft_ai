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

const NAMED_COLORS: Record<string, string> = {
  white: "#ffffff", black: "#000000", red: "#dc2626", green: "#16a34a", blue: "#2563eb", orange: "#ea580c",
  yellow: "#facc15", purple: "#7c3aed", pink: "#db2777", gray: "#6b7280", grey: "#6b7280", navy: "#1e3a8a", teal: "#0d9488",
};

/** Turn the colour formats models like to emit (#fff, rgb(), a name) into six-digit hex, or use the fallback. */
function toHexColor(value: unknown, fallback: string): string {
  if (typeof value !== "string") return fallback;
  let v = value.trim().toLowerCase();
  if (/^([0-9a-f]{3}|[0-9a-f]{6})$/.test(v)) v = `#${v}`; // the model forgot the leading #
  if (/^#[0-9a-f]{6}$/.test(v)) return v;
  const hsl = v.match(/^hsla?\(\s*(\d+(?:\.\d+)?)\s*[, ]\s*(\d+(?:\.\d+)?)%\s*[, ]\s*(\d+(?:\.\d+)?)%/);
  if (hsl) {
    const h = Number(hsl[1]) % 360, s = Math.min(100, Number(hsl[2])) / 100, l = Math.min(100, Number(hsl[3])) / 100;
    const a = s * Math.min(l, 1 - l);
    const channel = (n: number) => { const k = (n + h / 30) % 12; return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))).toString(16).padStart(2, "0"); };
    return `#${channel(0)}${channel(8)}${channel(4)}`;
  }
  const short = v.match(/^#([0-9a-f])([0-9a-f])([0-9a-f])$/);
  if (short) return `#${short[1]}${short[1]}${short[2]}${short[2]}${short[3]}${short[3]}`;
  const rgb = v.match(/^rgba?\(\s*(\d{1,3})\s*[, ]\s*(\d{1,3})\s*[, ]\s*(\d{1,3})/);
  if (rgb) return `#${[rgb[1], rgb[2], rgb[3]].map((n) => Math.min(255, Number(n)).toString(16).padStart(2, "0")).join("")}`;
  return NAMED_COLORS[v] ?? fallback;
}

function cleanTheme(theme: Partial<ThemeConfig> | undefined): ThemeConfig {
  const t = theme ?? {};
  const radius = typeof t.borderRadius === "string" ? t.borderRadius.trim().split(/\s+/)[0] : "";
  const font = typeof t.fontFamily === "string" ? t.fontFamily.replace(/[^-a-zA-Z0-9 ,]/g, "").trim().slice(0, 100) : "";
  return {
    primaryColor: toHexColor(t.primaryColor, DEFAULT_THEME.primaryColor),
    backgroundColor: toHexColor(t.backgroundColor, DEFAULT_THEME.backgroundColor),
    borderRadius: /^([0-9]+(?:\.[0-9]+)?(px|rem|em|%)?|0)$/i.test(radius) ? radius : DEFAULT_THEME.borderRadius,
    fontFamily: font || DEFAULT_THEME.fontFamily,
  };
}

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
   * Catch answers that are valid JSON but unusable. Small models sometimes split a
   * list of objects into one-key fragments ({"question"}, {"answer"}, ...) or drop the
   * headline. Throwing ParseError makes the caller retry instead of showing a broken design.
   */
  assertComplete(spec: ComponentSpec): void {
    const props = spec.properties as Record<string, unknown>;
    if (spec.type === ComponentType.PAGE && (typeof props.title !== "string" || !props.title.trim())) {
      throw new ParseError("Model output is missing the page headline");
    }
    for (const [name, value] of Object.entries(props)) {
      if (!Array.isArray(value) || value.length < 2 || !value.every((item) => item && typeof item === "object" && !Array.isArray(item))) continue;
      const keyCounts = value.map((item) => Object.keys(item as object).length);
      const distinctKeys = new Set(value.map((item) => Object.keys(item as object)[0]));
      if (keyCounts.every((count) => count === 1) && distinctKeys.size > 1) {
        throw new ParseError(`Model output split "${name}" into fragments`);
      }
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
      theme: cleanTheme(data.theme),
    };
  }
}
