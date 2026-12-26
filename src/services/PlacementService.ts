/**
 * ============================================================================
 * ROLE    : PlacementService - turn "put it below the header" into CSS selectors
 * LAYER   : Application Services
 *
 * Two layers: (1) a deterministic keyword resolver that always works offline,
 * (2) when a real AI provider is configured and the site outline is known, the
 * model proposes selectors grounded in the site's real landmarks. Every selector
 * is validated against a strict allow-list before it is stored, and the loader
 * only passes it to document.querySelector (which cannot execute code).
 * ============================================================================
 */
import { AIProvider } from "../ai/AIProvider";
import { Placement, PlacementPosition } from "../domain/models";
import { ValidationError } from "../domain/errors";

const POSITIONS: PlacementPosition[] = ["before", "after", "prepend", "append"];
const SELECTOR_PATTERN = /^[A-Za-z0-9_\-#.\s>+~,*:()\[\]="'^$|]{1,120}$/;

export function isSafeSelector(value: unknown): value is string {
  return typeof value === "string" && SELECTOR_PATTERN.test(value) && !/(javascript|expression|url\()/i.test(value);
}

export function isSafePathPattern(value: unknown): value is string {
  return typeof value === "string" && value.length <= 120 && (value === "*" || /^\/[A-Za-z0-9._~\-/]*\*?$/.test(value));
}

/** Does a page path match a stored pattern ("*", "/exact", "/prefix/*")? */
export function pathMatches(pattern: string, path: string): boolean {
  if (pattern === "*") return true;
  if (pattern.endsWith("*")) return path.startsWith(pattern.slice(0, -1));
  return path === pattern || path === `${pattern}/`;
}

type Target = { words: RegExp; selectors: string[] };
const TARGETS: Target[] = [
  { words: /\b(header|navbar|nav bar|navigation|menu|masthead)\b/, selectors: ["header", "nav", "[role=banner]", "#header", ".header"] },
  { words: /\bfooter\b/, selectors: ["footer", "[role=contentinfo]", "#footer", ".footer"] },
  { words: /\b(hero|banner|intro|landing)\b/, selectors: [".hero", "#hero", "section.hero", "main > section:first-of-type", "main"] },
  { words: /\bpricing|plans?\b/, selectors: ["#pricing", ".pricing", "section[id*=pricing]"] },
  { words: /\b(contact|get in touch)\b/, selectors: ["#contact", ".contact", "section[id*=contact]", "footer"] },
  { words: /\b(about|story|team)\b/, selectors: ["#about", ".about", "section[id*=about]"] },
  { words: /\b(services?|features?|products?)\b/, selectors: ["#services", "#features", ".services", ".features", "section[id*=feature]"] },
  { words: /\b(testimonials?|reviews?)\b/, selectors: ["#testimonials", ".testimonials", "section[id*=testimonial]"] },
  { words: /\b(faq|questions)\b/, selectors: ["#faq", ".faq", "section[id*=faq]"] },
  { words: /\b(blog|articles?|news)\b/, selectors: ["#blog", ".blog", "section[id*=blog]"] },
  { words: /\b(sidebar|side bar)\b/, selectors: ["aside", "#sidebar", ".sidebar"] },
  { words: /\b(main|content|body copy)\b/, selectors: ["main", "#main", "#content", ".content"] },
];

export interface ResolvedPlacement {
  selectors: string[];
  position: PlacementPosition;
  source: "AI" | "KEYWORDS" | "MANUAL";
}

export class PlacementService {
  /** @param ai optional real model; without it the keyword resolver is used. */
  constructor(private readonly ai?: AIProvider) {}

  /** Deterministic interpretation of a natural-language location. */
  resolveByKeywords(description: string): ResolvedPlacement {
    const text = description.toLowerCase();
    const explicit = (description.match(/(?:^|\s)([#.][A-Za-z][\w-]{0,40})(?=$|[\s,.;])/g) ?? [])
      .map((token) => token.trim()).filter(isSafeSelector);
    let position: PlacementPosition = "after";
    if (/\b(above|before|over|in front of|ahead of)\b/.test(text)) position = "before";
    else if (/\b(inside|top of|start of|beginning of|at the top)\b/.test(text)) position = "prepend";
    else if (/\b(bottom of|end of|at the end|at the bottom|last)\b/.test(text)) position = "append";
    else if (/\b(below|after|under|beneath|following)\b/.test(text)) position = "after";

    if (/\b(bottom|end) of (the )?(whole )?(page|site|website)\b|\bat the (very )?(bottom|end)\b/.test(text) && !explicit.length) {
      return { selectors: ["body"], position: "append", source: "KEYWORDS" };
    }
    const matched = TARGETS.find((target) => target.words.test(text));
    let selectors = [...explicit, ...(matched ? matched.selectors : [])];
    if (!selectors.length) {
      selectors = ["main", "body"];
      position = "append";
    }
    return { selectors: [...new Set(selectors)].slice(0, 5), position, source: "KEYWORDS" };
  }

  /** Resolve a user's description, optionally grounded in an outline of their page. */
  async resolve(description: string, outline?: string): Promise<ResolvedPlacement> {
    const cleaned = String(description ?? "").trim();
    if (cleaned.length < 3 || cleaned.length > 500) throw new ValidationError("Describe where the design should go (3 to 500 characters).");
    const fallback = this.resolveByKeywords(cleaned);
    if (!this.ai || !outline) return fallback;
    try {
      const schema = {
        type: "object",
        properties: { selectors: { type: "array", items: { type: "string" } }, position: { type: "string", enum: POSITIONS } },
        required: ["selectors", "position"],
      };
      const prompt = [
        "You place a UI block on an existing website. Return JSON with up to 4 CSS selectors in priority order and a position (before, after, prepend, append) relative to the first matching element.",
        "Use ONLY ids, classes and tags that appear in the page outline below. Prefer stable ids and semantic tags. Never invent class names.",
        `Page outline:\n${outline.slice(0, 4000)}`,
        `Where the owner wants it: ${cleaned}`,
      ].join("\n\n");
      const result = await this.ai.generateStructuredOutput({ prompt, schema });
      const parsed = JSON.parse(result.text.replace(/```json|```/g, "").trim()) as { selectors?: unknown; position?: unknown };
      const selectors = Array.isArray(parsed.selectors) ? parsed.selectors.filter(isSafeSelector).slice(0, 4) : [];
      const position = POSITIONS.find((candidate) => candidate === parsed.position);
      if (!selectors.length || !position) return fallback;
      return { selectors: [...new Set([...selectors, ...fallback.selectors])].slice(0, 6), position, source: "AI" };
    } catch {
      return fallback;
    }
  }

  /** Validate an explicit, user-edited placement. */
  static validateManual(input: { selectors?: unknown; position?: unknown; pathPattern?: unknown }): ResolvedPlacement & { pathPattern: string } {
    const selectors = Array.isArray(input.selectors) ? input.selectors : [];
    if (!selectors.length || selectors.length > 6 || !selectors.every(isSafeSelector)) throw new ValidationError("Provide 1 to 6 valid CSS selectors.");
    const position = POSITIONS.find((candidate) => candidate === input.position);
    if (!position) throw new ValidationError("Position must be before, after, prepend or append.");
    const pathPattern = input.pathPattern === undefined ? "*" : input.pathPattern;
    if (!isSafePathPattern(pathPattern)) throw new ValidationError("Page path must be * , /path or /prefix/*.");
    return { selectors: selectors as string[], position, source: "MANUAL", pathPattern };
  }
}

export type { Placement };

/** Summarise a page's landmarks (tags, ids, classes) so the model can ground its selectors. */
export function outlineHtml(html: string): string {
  const lines: string[] = [];
  const tag = /<(header|nav|main|section|article|aside|footer|div|h1|h2)\b([^>]*)>/gi;
  let match: RegExpExecArray | null;
  while ((match = tag.exec(html)) && lines.length < 70) {
    const attrs = match[2];
    const id = /\bid\s*=\s*["']([\w-]{1,40})["']/i.exec(attrs)?.[1];
    const cls = /\bclass\s*=\s*["']([\w\s-]{1,80})["']/i.exec(attrs)?.[1]?.trim().split(/\s+/).slice(0, 3).join(".");
    const name = match[1].toLowerCase();
    if (match[1].toLowerCase() === "div" && !id) continue;
    if ((name === "h1" || name === "h2")) {
      const text = html.slice(match.index + match[0].length, match.index + match[0].length + 80).replace(/<[^>]*>/g, "").trim().slice(0, 50);
      lines.push(`${name}: ${text}`);
    } else {
      lines.push(`${name}${id ? `#${id}` : ""}${cls ? `.${cls}` : ""}`);
    }
  }
  return lines.join("\n");
}
