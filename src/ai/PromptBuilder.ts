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

  /** Part 1: instructions that never change. */
  private static readonly BASE_INSTRUCTIONS =
    "You are a senior product designer and UI engineer. Translate the user's idea into a polished, commercially credible interface specification. Infer whether the user wants a complete page or a focused component; never ask them to choose a type. Infer sensible content, hierarchy, states, and interaction details. Prioritize responsive layouts, accessible contrast, semantic labels, refined typography, layered surfaces, and polished micro-interactions. Return useful, specific content rather than placeholders. Use six-digit hex values for theme colors. Respond ONLY with JSON matching the given schema.";

  /** Part 2: per-component-type rules (looked up by getComponentRules). */
  private static readonly COMPONENT_RULES: Record<ComponentType, string> = {
    [ComponentType.PAGE]: "Design a complete, cohesive single-page website for the exact company/product/topic the user named; never substitute Web-Craft branding or generic SaaS copy. Honor design languages such as glass, editorial, neo-brutalist, and aurora with visualStyle; use backgroundPattern for stripes, grid, or dots. Include navigation, an expressive hero, primary CTA, at least three topic-specific content sections, meaningful cards, and footer. If multiple images are requested, provide a gallery with at least three distinct, relevant public image URLs from images.unsplash.com and relevant imageUrl values for sections. Do not invent a brand logo. The renderer adds responsive advanced CSS, motion, and hover zooms.",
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
      `User request: ${this.userRequest}`,
    ]
      .filter(Boolean)
      .join("\n\n");
  }
}
