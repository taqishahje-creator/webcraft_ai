/**
 * ============================================================================
 * PATTERN : BUILDER
 * LAYER   : AI Generation Pipeline
 *
 * GoF PARTICIPANTS
 *   Builder / ConcreteBuilder -> PromptBuilder          (this class)
 *   Director                  -> GenerationService      (decides the build order)
 *   Product                   -> the final prompt string
 *
 * INTENT: separate the multi-step construction of a complex object from its
 * representation. A good prompt has many parts (base instructions, type rules,
 * style, schema, user text). The Builder replaces telescoping constructors and
 * scattered string concatenation with readable chained steps.
 *
 * MANAGEMENT RULES (guide 3.4) applied here
 *   - Intention-revealing step methods that return `this` (fluent interface).
 *   - The product (a string) is immutable once built.
 *   - Final validation happens ONLY in buildPrompt(), not in the steps.
 *   - NO side effects: no AI calls, no database, no I/O.
 *
 * USAGE:
 *   const prompt = new PromptBuilder()
 *     .forRequest("login form").forComponent(ComponentType.FORM)
 *     .withSchema(schema).withStyle("dark").buildPrompt();
 * ============================================================================
 */
import { ComponentType } from "../domain/enums";
import { ValidationError } from "../domain/errors";

export class PromptBuilder {
  // ---- parts collected step by step (all optional until buildPrompt()) ----
  private userRequest?: string;
  private componentType?: ComponentType;
  private style?: string;
  private schemaHint?: string;
  private referenceBlock?: string;
  private draftSpec?: string;

  /** Part 1: instructions that never change. */
  private static readonly BASE_INSTRUCTIONS = [
    "You are a principal product designer and front-end engineer at a top design studio. Translate the user's idea into a polished, commercially credible interface specification that could ship today.",
    "Infer whether the user wants a complete page or a focused component; never ask them to choose a type. Infer content, hierarchy, states and interaction details.",
    "Quality bar: (1) a clear visual hierarchy with one dominant message and one primary action; (2) specific, believable copy written for THIS business or idea - never lorem ipsum, never generic 'Your Brand' filler, no invented statistics presented as real data; (3) accessible contrast (body text at least 4.5:1 against the background) and semantic, descriptive labels; (4) a deliberate, cohesive palette chosen for THIS brand (not the default blue unless it truly fits): one confident primary color plus a restrained background, each a six-digit hex WITH the leading # such as #2d5a27; (5) a font stack that fits the personality (editorial serif, geometric sans, neutral system) using only letters, digits, spaces and commas; (6) a border radius that matches the personality (0px brutalist, 4-8px editorial, 12-20px friendly); (7) concise copy: short headlines, one-sentence supporting text.",
    "Study any reference designs supplied: borrow their structure, depth and level of craft, but write entirely new content for the user's request. Never copy reference wording.",
    "Respond ONLY with JSON matching the given schema.",
  ].join(" ");

  /** Part 2: per-component-type rules (looked up by getComponentRules). */
  private static readonly COMPONENT_RULES: Record<ComponentType, string> = {
    [ComponentType.PAGE]: "Design a complete, cohesive single-page website for the exact company/product/topic the user named; never substitute Web-Craft branding or generic SaaS copy. Pick visualStyle (STANDARD, GLASS, EDITORIAL, BRUTALIST, AURORA) and backgroundPattern (NONE, STRIPES, GRID, DOTS) to match the requested design language. Use heroLayout CENTERED for bold statements and SPLIT when imagery matters. Structure: brand, 3-5 navLinks whose href is one of #features, #about, #stats, #gallery, #pricing, #testimonials, #faq or #contact; an eyebrow, a benefit-led title, a one-sentence subtitle, a primary ctaLabel and (optionally) a secondaryCtaLabel; 3 to 4 topic-specific sections that alternate layout (SPLIT, REVERSE, CENTERED) with a meaningful cardTitle/cardBody each; and a footerNote with footerLinks. Add only the optional blocks that make sense for the business: stats (3-4 plausible, clearly generic figures), pricing (2-3 tiers, mark the recommended tier highlighted), testimonials (2-3 short, believable quotes with author and role), faq (3-5 real questions). If images are requested or appropriate, give a gallery of at least three distinct, relevant public images from images.unsplash.com plus a hero imageUrl and relevant section imageUrl values. Do not invent a brand logo. The renderer supplies responsive CSS, motion and hover effects.",
    [ComponentType.COMPONENT]: "Design one focused, self-contained interface element that matches the request (for example a feature card, pricing card, testimonial, dashboard widget, hero section, or button group). Return a precise variant, concise eyebrow/title/description, optional label/value/actionLabel, and a few useful items when needed. The renderer adds responsive styling and subtle motion.",
    [ComponentType.FORM]: "Build a complete accessible form. For login include email and password, remember-me/forgot-password affordances, and sign-in action. For signup include name/email/password. For contact include relevant fields. Return title, subtitle, mode, fields (name, label, type, required), submitLabel, and a secondaryLabel when appropriate.",
    [ComponentType.NAVBAR]: "Include brand, links (label, href) and an optional CTA button.",
    [ComponentType.THEME]: "Focus on color palette, typography and spacing tokens.",
    [ComponentType.ANIMATION]: "Include target, trigger, duration (ms), easing and keyframes.",
  };

  // ------------------------------ build steps ------------------------------

  /** Step: set the user's natural-language request (required). */
  forRequest(text: string): this {
    this.userRequest = text.trim();
    return this;
  }

  /** Step: set which component is being generated (required). */
  forComponent(type: ComponentType): this {
    this.componentType = type;
    return this;
  }

  /** Step: add optional style preferences, e.g. "dark, rounded". Empty string = skipped. */
  withStyle(style: string): this {
    this.style = style.trim();
    return this;
  }

  /** Step: embed the expected output schema so the model knows the exact shape. */
  withSchema(schema: object): this {
    this.schemaHint = JSON.stringify(schema);
    return this;
  }

  /**
   * Step: add retrieved reference designs (few-shot context). Each example is
   * trimmed so the prompt stays within a predictable size. Empty list = skipped.
   */
  withExamples(examples: Array<{ title: string; description: string; specification: unknown }>): this {
    this.referenceBlock = examples.length
      ? examples.map((example, index) =>
        `Reference ${index + 1} - ${example.title}: ${example.description}\n${JSON.stringify(PromptBuilder.condense(example.specification))}`).join("\n\n")
      : undefined;
    return this;
  }

  /**
   * Shrink a specification for use as a reference WITHOUT breaking its shape:
   * arrays keep their first two items, long strings are shortened, URLs dropped.
   * The result is still valid JSON (cutting the text at N characters would not be),
   * which matters because a truncated example makes smaller models lose the plot.
   */
  static condense(value: unknown, depth = 0): unknown {
    if (typeof value === "string") {
      if (/^https?:\/\//i.test(value)) return "https://example.com/image.jpg";
      return value.length > 70 ? `${value.slice(0, 67)}...` : value;
    }
    if (Array.isArray(value)) return value.slice(0, 2).map((item) => PromptBuilder.condense(item, depth + 1));
    if (value && typeof value === "object" && depth < 6) {
      return Object.fromEntries(Object.entries(value as Record<string, unknown>).map(([key, item]) => [key, PromptBuilder.condense(item, depth + 1)]));
    }
    return value;
  }

  /** Step: switch into review mode - improve an existing draft instead of starting from scratch. */
  forRefinement(draftSpecification: unknown): this {
    this.draftSpec = JSON.stringify(draftSpecification).slice(0, 12000);
    return this;
  }

  /** Diagram operation getComponentRules(): rules text for one component type. */
  getComponentRules(type: ComponentType): string {
    return PromptBuilder.COMPONENT_RULES[type];
  }

  /**
   * Diagram operation buildPrompt(): assemble the parts into the final prompt.
   * All validation is centralised here (guide 3.4).
   * @throws ValidationError if a required step was skipped
   */
  buildPrompt(): string {
    // Validate required parts once, at the end.
    if (!this.userRequest) throw new ValidationError("PromptBuilder: user request is required");
    if (!this.componentType) throw new ValidationError("PromptBuilder: component type is required");

    // Assemble in a fixed order; optional parts that were not set are dropped.
    return [
      PromptBuilder.BASE_INSTRUCTIONS,
      `Component type: ${this.componentType}`,
      `Rules: ${this.getComponentRules(this.componentType)}`,
      this.style ? `Style preferences: ${this.style}` : "",
      this.schemaHint ? `Schema: ${this.schemaHint}` : "",
      this.referenceBlock ? `Reference designs. Study their quality, structure and level of detail, then write ORIGINAL content for the user request: never reuse their names, wording or images. They are shortened for brevity (arrays show two items); your answer must be COMPLETE, with every field and a full set of items.\n${this.referenceBlock}` : "",
      this.draftSpec
        ? `Draft specification to improve:\n${this.draftSpec}\n\nReview the draft like a senior art director: strengthen the headline and copy, fix weak contrast, add missing structure the request implies, remove filler and placeholders, and keep what already works. Return the COMPLETE improved specification as JSON.`
        : "",
      `User request: ${this.userRequest}`,
    ]
      .filter(Boolean)
      .join("\n\n");
  }
}
