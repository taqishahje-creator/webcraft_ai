/**
 * ============================================================================
 * PATTERN : STRATEGY  (ConcreteStrategy - offline fake)
 * LAYER   : AI Generation Pipeline
 *
 * PURPOSE: lets you run and demo the whole pipeline without a Gemini API key,
 * network access or cost. It returns canned JSON that follows the same schema
 * the real model would. Selected automatically when GEMINI_API_KEY is missing.
 * Also handy as a fake in unit tests.
 * ============================================================================
 */
import { AIProvider, StructuredOutputRequest } from "./AIProvider";

const DEFAULT_THEME = { primaryColor: "#7c3aed", backgroundColor: "#faf5ff", borderRadius: "12px", fontFamily: "Inter, sans-serif" };

export class MockProvider implements AIProvider {
  async generateStructuredOutput({ prompt }: StructuredOutputRequest) {
    // The prompt contains "Component type: X" (written by PromptBuilder).
    const type = /Component type: (\w+)/.exec(prompt)?.[1] ?? "FORM";
    const userRequest = /User request:\s*([\s\S]*)$/i.exec(prompt)?.[1] ?? prompt;
    const request = userRequest.toLowerCase();
    const starterContext = /Starter specification context:\s*\{([^}]*)\}/i.exec(userRequest)?.[1] ?? "";
    const latestRefinement = /Latest refinement:\s*([\s\S]*)/i.exec(userRequest)?.[1] ?? "";
    const starterTitle = /"title":"([^"]{1,120})"/i.exec(starterContext)?.[1];
    const starterBrand = /"brand":"([^"]{1,60})"/i.exec(starterContext)?.[1];
    const preserveStarterTitle = starterTitle && !/\b(title|heading|headline)\b/i.test(latestRefinement);
    const dark = /dark|night|midnight/.test(request);
    const beverage = /beverage|drink|soda|cola|refreshment/.test(request);
    const isPepsi = /\bpepsi\b/.test(request);
    const namedBrand = starterBrand || /\bfor\s+(?:(?:a|an|the)\s+)?([A-Z][A-Za-z0-9&'-]*(?:\s+[A-Z][A-Za-z0-9&'-]*)?)/.exec(userRequest)?.[1];
    const pageBrand = isPepsi ? "Pepsi" : namedBrand || (beverage ? "Beverage Co." : /fashion|store|shop|commerce/.test(request) ? "Atelier" : "Studio");
    const striped = /stripe|striped|zebra|black and white/.test(request);
    const glass = /glass|glassmorphism|frosted/.test(request);
    const visualStyle = glass ? "GLASS" : /neo.?brutalist|brutalist/.test(request) ? "BRUTALIST"
      : /editorial|magazine|serif/.test(request) ? "EDITORIAL"
        : /aurora|glow|luminous gradient/.test(request) ? "AURORA" : "STANDARD";
    const backgroundPattern = striped ? "STRIPES" : /\bgrid\b/.test(request) ? "GRID" : /\bdots?\b/.test(request) ? "DOTS" : "NONE";
    const primaryColor = isPepsi ? "#005CB4" : /green|mint|eco/.test(request) ? "#16a34a"
      : /orange|coral|sunset/.test(request) ? "#ea580c"
        : /blue|ocean|calm/.test(request) ? "#2563eb"
          : /pink|rose/.test(request) ? "#db2777" : DEFAULT_THEME.primaryColor;
    const theme = { ...DEFAULT_THEME, primaryColor, backgroundColor: dark ? "#111827" : DEFAULT_THEME.backgroundColor };

    const properties: Record<string, unknown> = {
      PAGE: {
        brand: pageBrand,
        title: preserveStarterTitle ? starterTitle : beverage ? (isPepsi ? "A brighter kind of refreshment." : "Find your next favorite.") : /dashboard|analytics/.test(request) ? "See the bigger picture." : /fashion|store|shop/.test(request) ? "A considered way to discover more." : "Make your next idea real.",
        subtitle: beverage ? (isPepsi ? "Meet the drinks made to bring a little more sparkle to every moment." : "A lively collection of drinks, flavors, and moments worth sharing.") : /dashboard|analytics/.test(request) ? "A focused workspace for the signals, decisions, and momentum that matter." : "A thoughtful digital experience shaped around your idea.",
        ctaLabel: beverage ? "Explore the range" : /contact|inquiry|studio/.test(request) ? "Start a conversation" : "Get started",
        visualStyle,
        backgroundPattern,
        imageUrl: beverage
          ? "https://images.unsplash.com/photo-1544145945-f90425340c7e?auto=format&fit=crop&w=1400&q=88"
          : /dashboard|analytics|workspace|app/.test(request)
            ? "https://images.unsplash.com/photo-1497366754035-f200968a6e72?auto=format&fit=crop&w=1200&q=85"
            : /nature|travel|outdoor|landscape/.test(request)
              ? "https://images.unsplash.com/photo-1500530855697-b586d89ba3ee?auto=format&fit=crop&w=1200&q=85"
              : "https://images.unsplash.com/photo-1498050108023-c5249f4df085?auto=format&fit=crop&w=1200&q=85",
        navLinks: beverage
          ? [{ label: "Our drinks", href: "#features" }, { label: "Our story", href: "#about" }, { label: "Explore", href: "#gallery" }]
          : [{ label: "Features", href: "#features" }, { label: "About", href: "#about" }, { label: "Contact", href: "#contact" }],
        sections: beverage ? [
          { kicker: "A classic, reimagined", title: "A little fizz goes a long way.", body: `Discover the ${pageBrand} range, from familiar favorites to bright new ways to refresh your day.`, cardTitle: "Made for the moment", cardBody: "A crisp pour, a lively sparkle, and a reason to pause.", imageUrl: "https://images.unsplash.com/photo-1551024709-8f23befc6f87?auto=format&fit=crop&w=900&q=85" },
          { kicker: "Find your favorite", title: "More flavor. More ways to share.", body: "Explore a collection for lunch breaks, late nights, celebrations, and everything in between.", cardTitle: "A range with personality", cardBody: "Pick your pour and make the moment yours.", imageUrl: "https://images.unsplash.com/photo-1514362545857-3bc16c4c7d1b?auto=format&fit=crop&w=900&q=85" },
          { kicker: "Good together", title: "Bring people around the table.", body: "The best moments are often the simple ones: good company, a favorite drink, and time to enjoy it.", cardTitle: "Share a little joy", cardBody: "Pour something refreshing and pass it around.", imageUrl: "https://images.unsplash.com/photo-1551024709-8f23befc6f87?auto=format&fit=crop&w=900&q=85" },
        ] : [
          { kicker: "01", title: "Make every interaction count.", body: "Turn complex ideas into a clear experience with purposeful structure, premium visual rhythm, and content that moves people forward.", cardTitle: "Built for clarity", cardBody: "Simple patterns, thoughtful details, and a strong point of view." },
          { kicker: "02", title: "Ready for the next chapter.", body: "Give your product a foundation that can evolve without losing its character.", cardTitle: "Designed to scale", cardBody: "From first impression to lasting relationship." },
        ],
        gallery: beverage ? [
          { title: isPepsi ? "The original" : "A familiar favorite", description: "A crisp classic, ready for the moment.", imageUrl: "https://images.unsplash.com/photo-1554866585-cd94860890b7?auto=format&fit=crop&w=900&q=85" },
          { title: "Bright citrus", description: "A lively twist with a refreshing finish.", imageUrl: "https://images.unsplash.com/photo-1551024709-8f23befc6f87?auto=format&fit=crop&w=900&q=85" },
          { title: "Made to share", description: "Good company makes every pour better.", imageUrl: "https://images.unsplash.com/photo-1514362545857-3bc16c4c7d1b?auto=format&fit=crop&w=900&q=85" },
        ] : [],
      },
      FORM: {
        title: /login|log-in|sign-in/.test(request) ? "Welcome back" : /signup|sign-up|register|onboard/.test(request) ? "Create your account" : /contact|inquiry/.test(request) ? "Let's talk" : "Get started",
        subtitle: "A few details are all we need to get you moving.",
        mode: /login|log-in|sign-in/.test(request) ? "login" : /signup|sign-up|register|onboard/.test(request) ? "signup" : "form",
        fields: [
          ...( /signup|sign-up|register|onboard/.test(request) ? [{ name: "name", label: "Full name", type: "text", required: true }] : []),
          { name: "email", label: "Email", type: "email", required: true },
          ...( /login|log-in|sign-in|signup|sign-up|register|password|account/.test(request) ? [{ name: "password", label: "Password", type: "password", required: true }] : []),
          ...( /message|contact|inquiry/.test(request) ? [{ name: "message", label: "Message", type: "text", required: false }] : []),
        ],
        submitLabel: /signup|sign-up|register|onboard/.test(request) ? "Create account" : /contact|inquiry/.test(request) ? "Send message" : "Continue",
        secondaryLabel: /login|log-in|sign-in/.test(request) ? "Forgot password?" : /signup|sign-up|register/.test(request) ? "Already have an account? Sign in" : "",
      },
      COMPONENT: {
        variant: /pricing/.test(request) ? "pricing" : /testimonial|review|quote/.test(request) ? "testimonial" : /stat|metric|analytics/.test(request) ? "stat" : /button/.test(request) ? "action" : "feature",
        eyebrow: /pricing/.test(request) ? "Simple plans" : /testimonial|review|quote/.test(request) ? "Customer story" : "Designed for you",
        title: /pricing/.test(request) ? "Everything you need to grow." : /testimonial|review|quote/.test(request) ? "A calmer way to do great work." : "Make room for your best work.",
        description: "Thoughtful details, clear priorities, and a focused experience that helps you move forward.",
        label: /testimonial|review|quote/.test(request) ? "Maya Chen · Product lead" : "Featured",
        value: /stat|metric|analytics/.test(request) ? "94.8%" : "",
        actionLabel: /button|action/.test(request) ? "Get started" : "Explore details",
        items: [{ title: "Built for clarity", description: "Everything in the right place." }, { title: "Made to adapt", description: "A flexible foundation that grows with you." }],
      },
      NAVBAR: {
        brand: isPepsi ? "Pepsi" : /fashion|store|shop|commerce/.test(request) ? "Atelier" : "Your Brand",
        links: /dashboard|app|product/.test(request)
          ? [{ label: "Overview", href: "/" }, { label: "Reports", href: "/reports" }, { label: "Team", href: "/team" }]
          : [{ label: "Home", href: "/" }, { label: "Features", href: "/features" }, { label: "Contact", href: "/contact" }],
      },
      THEME: { tokens: { spacing: "8px", surface: theme.backgroundColor, accent: theme.primaryColor, radius: "12px" } },
      ANIMATION: { target: ".card", trigger: /hover|interaction/.test(request) ? "hover" : "load", durationMs: /fast|snappy/.test(request) ? 250 : 600, easing: "ease-out" },
    }[type] as Record<string, unknown>;

    const text = JSON.stringify({ type, properties, theme });
    return {
      text,
      inputTokens: Math.ceil(prompt.length / 4),
      outputTokens: Math.ceil(text.length / 4),
    };
  }
}
