/**
 * ============================================================================
 * ROLE    : Pipeline step "ComponentTypeRouter" (see AI Generation Pipeline box)
 * LAYER   : AI Generation Pipeline
 *
 * RESPONSIBILITIES (diagram operations)
 *   selectComponentType() -> infer a complete page or focused UI component
 *   getSchema()           -> return the JSON schema for that type
 *
 * DESIGN NOTE: the guide marks this as the future home of a Factory
 * (ComponentFactory, priority P1). Today it is a simple lookup-table router;
 * if adding component types becomes messy, evolve this class into a Factory.
 * Adding a type = one enum value + one keyword rule + one schema entry.
 * ============================================================================
 */
import { ComponentType } from "../domain/enums";
import { ValidationError } from "../domain/errors";

/** Theme tokens are shared by every component's schema. */
const THEME_SCHEMA = {
  type: "object",
  properties: {
    primaryColor: { type: "string" },
    backgroundColor: { type: "string" },
    borderRadius: { type: "string" },
    fontFamily: { type: "string" },
  },
  required: ["primaryColor", "backgroundColor", "borderRadius", "fontFamily"],
};

/** Wraps type-specific `properties` in the common { type, properties, theme } envelope. */
const envelope = (properties: object) => ({
  type: "object",
  properties: { type: { type: "string" }, properties, theme: THEME_SCHEMA },
  required: ["type", "properties", "theme"],
});

export class ComponentTypeRouter {
  /**
   * Ordered keyword rules. These include common product language, not just
   * component names, because users naturally ask for "a sign-up experience"
   * or "the top navigation of my app" rather than naming the component.
   */
  private static readonly INTENT_RULES: Array<[ComponentType, Array<[RegExp, number]>]> = [
    [ComponentType.PAGE, [[/\b(complete|full|entire|whole)\s+(single[- ]?)?page\b/i, 10], [/\b(landing page|homepage|home page|website|web page|marketing page|product page|portfolio|app shell|dashboard|web app|application|app experience|website section(s)?)\b/i, 7], [/\b(create|build|design|make)\b.{0,35}\b(site|website|app|application|page|dashboard)\b/i, 5]]],
    [ComponentType.COMPONENT, [[/\b(card|tile|widget|pricing table|testimonial|feature block|hero section|small section|ui component|component|button|badge|statistic|metric)\b/i, 7], [/\b(part|piece|segment|section)\b.{0,30}\b(site|page|interface|web)\b/i, 5]]],
    [ComponentType.FORM, [[/\b(login|log-in|signup|sign-up|register|checkout|questionnaire|survey)\b/i, 5], [/\b(form|input|field|contact|newsletter|search bar)\b/i, 4]]],
    [ComponentType.NAVBAR, [[/\b(navbar|navigation bar|top navigation|sidebar|toolbar|top bar)\b/i, 7], [/\b(nav|navigation|menu|header|footer)\b/i, 4]]],
    [ComponentType.ANIMATION, [[/\b(microinteraction|scroll effect|hover state|loading animation)\b/i, 7], [/\b(animat|transition|motion|hover|fade|slide|bounce|loading)\w*/i, 4]]],
    [ComponentType.THEME, [[/\b(design system|brand identity|visual language|spacing tokens)\b/i, 7], [/\b(theme|palette|colou?rs?|dark mode|light mode|typography)\b/i, 4]]],
  ];

  /** One output schema per component type. */
  private static readonly SCHEMAS: Record<ComponentType, object> = {
    [ComponentType.PAGE]: envelope({
      type: "object",
      properties: {
        brand: { type: "string" }, title: { type: "string" }, subtitle: { type: "string" }, ctaLabel: { type: "string" },
        visualStyle: { type: "string", enum: ["STANDARD", "GLASS", "EDITORIAL", "BRUTALIST", "AURORA"] },
        backgroundPattern: { type: "string", enum: ["NONE", "STRIPES", "GRID", "DOTS"] },
        eyebrow: { type: "string" }, secondaryCtaLabel: { type: "string" },
        heroLayout: { type: "string", enum: ["SPLIT", "CENTERED"] },
        imageUrl: { type: "string" },
        navLinks: { type: "array", items: { type: "object", properties: { label: { type: "string" }, href: { type: "string" } } } },
        stats: { type: "array", items: { type: "object", properties: { value: { type: "string" }, label: { type: "string" } } } },
        pricingTitle: { type: "string" },
        pricing: { type: "array", items: { type: "object", properties: {
          name: { type: "string" }, price: { type: "string" }, period: { type: "string" }, highlighted: { type: "boolean" },
          ctaLabel: { type: "string" }, features: { type: "array", items: { type: "string" } },
        } } },
        testimonialsTitle: { type: "string" },
        testimonials: { type: "array", items: { type: "object", properties: {
          quote: { type: "string" }, author: { type: "string" }, role: { type: "string" },
        } } },
        faqTitle: { type: "string" },
        faq: { type: "array", items: { type: "object", properties: { question: { type: "string" }, answer: { type: "string" } } } },
        footerNote: { type: "string" },
        footerLinks: { type: "array", items: { type: "object", properties: { label: { type: "string" }, href: { type: "string" } } } },
        gallery: { type: "array", items: { type: "object", properties: {
          title: { type: "string" }, description: { type: "string" }, imageUrl: { type: "string" },
        } } },
        sections: { type: "array", items: { type: "object", properties: {
          kicker: { type: "string" }, title: { type: "string" }, body: { type: "string" },
          cardTitle: { type: "string" }, cardBody: { type: "string" }, imageUrl: { type: "string" },
          layout: { type: "string", enum: ["SPLIT", "REVERSE", "CENTERED"] },
        } } },
      },
    }),
    [ComponentType.FORM]: envelope({
      type: "object",
      properties: {
        title: { type: "string" }, subtitle: { type: "string" }, fields: { type: "array", items: { type: "object", properties: {
          name: { type: "string" }, label: { type: "string" }, type: { type: "string" }, required: { type: "boolean" },
        } } },
        submitLabel: { type: "string" }, secondaryLabel: { type: "string" }, mode: { type: "string" },
      },
    }),
    [ComponentType.COMPONENT]: envelope({
      type: "object",
      properties: {
        variant: { type: "string" }, eyebrow: { type: "string" }, title: { type: "string" },
        description: { type: "string" }, label: { type: "string" }, value: { type: "string" },
        actionLabel: { type: "string" }, items: { type: "array", items: { type: "object" } },
      },
    }),
    [ComponentType.NAVBAR]: envelope({
      type: "object",
      properties: { brand: { type: "string" }, links: { type: "array", items: { type: "object", properties: { label: { type: "string" }, href: { type: "string" } } } } },
    }),
    [ComponentType.THEME]: envelope({ type: "object", properties: { tokens: { type: "object" } } }),
    [ComponentType.ANIMATION]: envelope({
      type: "object",
      properties: {
        target: { type: "string" }, trigger: { type: "string" },
        durationMs: { type: "number" }, easing: { type: "string" },
      },
    }),
  };

  /**
   * Infer the requested output; a focused component is the safe default.
   * @param request  the user's prompt
   * @param explicit type chosen in the UI; if present it always wins
   */
  selectComponentType(request: string, explicit?: ComponentType): ComponentType {
    if (explicit) {
      if (!Object.values(ComponentType).includes(explicit)) throw new ValidationError("Invalid component type.");
      return explicit;
    }
    const cleanRequest = request.trim();
    const ranked = ComponentTypeRouter.INTENT_RULES
      .map(([type, rules]) => ({ type, score: rules.reduce((total, [pattern, weight]) => total + (pattern.test(cleanRequest) ? weight : 0), 0) }))
      .filter((result) => result.score > 0)
      .sort((a, b) => b.score - a.score);
    return ranked[0]?.type ?? ComponentType.COMPONENT;
  }

  /** JSON schema the model must follow for the given component type. */
  getSchema(type: ComponentType): Record<string, unknown> {
    return ComponentTypeRouter.SCHEMAS[type] as Record<string, unknown>;
  }
}
