import { ComponentType } from "../domain/enums";
import { ComponentSpec } from "../domain/models";
import { PreviewService } from "./PreviewService";

export interface DesignStarter {
  id: string;
  name: string;
  category: "PAGE" | "COMPONENT";
  summary: string;
  language: string;
  prompt: string;
  specification: ComponentSpec;
  previewHtml: string;
}

type StarterDefinition = Omit<DesignStarter, "previewHtml">;

const STARTERS: StarterDefinition[] = [
  {
    id: "coastline-beverage",
    name: "Coastline Beverage",
    category: "PAGE",
    summary: "A vivid beverage launch page with layered glass surfaces and a product gallery.",
    language: "Aurora glass",
    prompt: "Create a complete premium beverage launch website for Coastline with a glass aesthetic, rich blue accents, a confident hero, product sections, and a multi-image gallery.",
    specification: {
      type: ComponentType.PAGE,
      properties: {
        brand: "COASTLINE",
        title: "Find your own kind of refreshment.",
        subtitle: "Bright flavors, thoughtful ingredients, and a little more sparkle for the everyday.",
        ctaLabel: "Explore the collection",
        visualStyle: "GLASS",
        backgroundPattern: "NONE",
        imageUrl: "https://images.unsplash.com/photo-1554866585-cd94860890b7?auto=format&fit=crop&w=1400&q=88",
        navLinks: [{ label: "Our drinks", href: "#features" }, { label: "Our story", href: "#about" }, { label: "Discover", href: "#gallery" }],
        sections: [
          { kicker: "Made for a pause", title: "A brighter take on the daily ritual.", body: "A crisp pour and a considered blend make the small moments feel a little more special.", cardTitle: "The original blend", cardBody: "Balanced, bright, and ready when you are.", imageUrl: "https://images.unsplash.com/photo-1544145945-f90425340c7e?auto=format&fit=crop&w=900&q=85" },
          { kicker: "Find your flavor", title: "A little character in every can.", body: "Explore a playful range built around fresh flavors and clear, uncomplicated ingredients.", cardTitle: "Citrus, with a twist", cardBody: "A lively finish for wherever the day takes you.", imageUrl: "https://images.unsplash.com/photo-1551024709-8f23befc6f87?auto=format&fit=crop&w=900&q=85" },
          { kicker: "Better together", title: "Bring something good to the table.", body: "The best ideas often start with good company, a favorite drink, and a reason to stay awhile.", cardTitle: "Made to be shared", cardBody: "Good company is always in season.", imageUrl: "https://images.unsplash.com/photo-1514362545857-3bc16c4c7d1b?auto=format&fit=crop&w=900&q=85" },
        ],
        gallery: [
          { title: "The bright one", description: "A crisp classic for the everyday.", imageUrl: "https://images.unsplash.com/photo-1554866585-cd94860890b7?auto=format&fit=crop&w=900&q=85" },
          { title: "Citrus notes", description: "A lively blend with a refreshing finish.", imageUrl: "https://images.unsplash.com/photo-1551024709-8f23befc6f87?auto=format&fit=crop&w=900&q=85" },
          { title: "The shared moment", description: "A little something to pass around.", imageUrl: "https://images.unsplash.com/photo-1514362545857-3bc16c4c7d1b?auto=format&fit=crop&w=900&q=85" },
        ],
      },
      theme: { primaryColor: "#1769aa", backgroundColor: "#edf7ff", borderRadius: "18px", fontFamily: "Inter, sans-serif" },
    },
  },
  {
    id: "atelier-editorial",
    name: "Atelier Objects",
    category: "PAGE",
    summary: "A quiet fashion storefront with oversized editorial type and a gallery-led layout.",
    language: "Editorial",
    prompt: "Create a complete editorial fashion storefront for Atelier Objects. Use an elegant serif-led editorial language, oversized typography, a quiet neutral palette, product imagery, and an immersive collection gallery.",
    specification: {
      type: ComponentType.PAGE,
      properties: {
        brand: "ATELIER OBJECTS",
        title: "Considered pieces. Lasting presence.",
        subtitle: "A thoughtful collection for everyday rituals, made to be kept and worn often.",
        ctaLabel: "Discover the collection",
        visualStyle: "EDITORIAL",
        backgroundPattern: "GRID",
        imageUrl: "https://images.unsplash.com/photo-1490481651871-ab68de25d43d?auto=format&fit=crop&w=1400&q=88",
        navLinks: [{ label: "New arrivals", href: "#features" }, { label: "Our approach", href: "#about" }, { label: "Collections", href: "#gallery" }],
        sections: [
          { kicker: "01 / New season", title: "A softer shape for the everyday.", body: "Easy layers and considered proportions create a wardrobe that feels unmistakably your own.", cardTitle: "The everyday edit", cardBody: "A few thoughtful essentials, made to work together.", imageUrl: "https://images.unsplash.com/photo-1490481651871-ab68de25d43d?auto=format&fit=crop&w=900&q=85" },
          { kicker: "02 / Materials", title: "Good design begins with what lasts.", body: "Natural texture, considered construction, and honest details give every piece a longer life.", cardTitle: "Made with intention", cardBody: "Quality you can see, and feel, season after season.", imageUrl: "https://images.unsplash.com/photo-1483985988355-763728e1935b?auto=format&fit=crop&w=900&q=85" },
          { kicker: "03 / The studio", title: "Less noise. More point of view.", body: "We build small collections around useful silhouettes, beautiful materials, and a clear sense of purpose.", cardTitle: "A considered wardrobe", cardBody: "Pieces that make getting dressed feel simple.", imageUrl: "https://images.unsplash.com/photo-1485230895905-ec40ba36b9bc?auto=format&fit=crop&w=900&q=85" },
        ],
        gallery: [
          { title: "The relaxed layer", description: "Soft structure for slow mornings.", imageUrl: "https://images.unsplash.com/photo-1490481651871-ab68de25d43d?auto=format&fit=crop&w=900&q=85" },
          { title: "Everyday uniform", description: "A reliable shape with thoughtful detail.", imageUrl: "https://images.unsplash.com/photo-1483985988355-763728e1935b?auto=format&fit=crop&w=900&q=85" },
          { title: "The weekend edit", description: "Comfort, with a little more intention.", imageUrl: "https://images.unsplash.com/photo-1485230895905-ec40ba36b9bc?auto=format&fit=crop&w=900&q=85" },
        ],
      },
      theme: { primaryColor: "#885f4d", backgroundColor: "#f7f3ed", borderRadius: "4px", fontFamily: "Georgia, serif" },
    },
  },
  {
    id: "northstar-analytics",
    name: "Northstar Analytics",
    category: "PAGE",
    summary: "A dark, luminous product page for a data platform with an aurora-inspired visual system.",
    language: "Aurora",
    prompt: "Create a complete dark aurora-inspired website for Northstar Analytics. Show a clear product story, data-focused sections, luminous gradients, subtle motion, and a confident product CTA.",
    specification: {
      type: ComponentType.PAGE,
      properties: {
        brand: "NORTHSTAR",
        title: "See the signal. Move with confidence.",
        subtitle: "A calmer workspace for the data, decisions, and momentum that move your team forward.",
        ctaLabel: "Explore the platform",
        visualStyle: "AURORA",
        backgroundPattern: "DOTS",
        imageUrl: "https://images.unsplash.com/photo-1497366754035-f200968a6e72?auto=format&fit=crop&w=1400&q=88",
        navLinks: [{ label: "Platform", href: "#features" }, { label: "Customers", href: "#about" }, { label: "Explore", href: "#gallery" }],
        sections: [
          { kicker: "One clear view", title: "Make the complex feel navigable.", body: "Bring the right signals into one thoughtful workspace, so every team can see what matters next.", cardTitle: "Live team signals", cardBody: "A shared view of progress, priorities, and momentum.", imageUrl: "https://images.unsplash.com/photo-1497366754035-f200968a6e72?auto=format&fit=crop&w=900&q=85" },
          { kicker: "Built for clarity", title: "From raw data to useful decisions.", body: "Connect activity, spot meaningful changes, and turn information into action without losing the bigger picture.", cardTitle: "Insights that connect", cardBody: "Clear context for the people making the next call.", imageUrl: "https://images.unsplash.com/photo-1497366216548-37526070297c?auto=format&fit=crop&w=900&q=85" },
          { kicker: "Better together", title: "Give every team the same north star.", body: "Share a common language for progress and keep the work moving in the same direction.", cardTitle: "One shared direction", cardBody: "Aligned teams make better decisions, faster.", imageUrl: "https://images.unsplash.com/photo-1521737711867-e3b97375f902?auto=format&fit=crop&w=900&q=85" },
        ],
        gallery: [
          { title: "A clear overview", description: "The details, without the noise.", imageUrl: "https://images.unsplash.com/photo-1497366754035-f200968a6e72?auto=format&fit=crop&w=900&q=85" },
          { title: "Signals in context", description: "Patterns your whole team can understand.", imageUrl: "https://images.unsplash.com/photo-1497366216548-37526070297c?auto=format&fit=crop&w=900&q=85" },
          { title: "Shared momentum", description: "A better view of what comes next.", imageUrl: "https://images.unsplash.com/photo-1521737711867-e3b97375f902?auto=format&fit=crop&w=900&q=85" },
        ],
      },
      theme: { primaryColor: "#8a7cff", backgroundColor: "#111827", borderRadius: "20px", fontFamily: "Inter, sans-serif" },
    },
  },
  {
    id: "fieldnotes-travel",
    name: "Fieldnotes Travel",
    category: "PAGE",
    summary: "A bold travel journal landing page with documentary imagery and a graphic grid.",
    language: "Neo-brutalist",
    prompt: "Create a complete bold neo-brutalist travel journal website for Fieldnotes Travel. Use a graphic grid, heavy contrast, expressive typography, destination stories, and image-led cards.",
    specification: {
      type: ComponentType.PAGE,
      properties: {
        brand: "FIELDNOTES",
        title: "Take the long way somewhere.",
        subtitle: "Independent guides for curious people, quieter places, and the roads worth remembering.",
        ctaLabel: "Find your next trip",
        visualStyle: "BRUTALIST",
        backgroundPattern: "STRIPES",
        imageUrl: "https://images.unsplash.com/photo-1501785888041-af3ef285b470?auto=format&fit=crop&w=1400&q=88",
        navLinks: [{ label: "Destinations", href: "#features" }, { label: "Journal", href: "#about" }, { label: "Guides", href: "#gallery" }],
        sections: [
          { kicker: "01 / Go further", title: "Small roads. Bigger stories.", body: "Find thoughtful itineraries, local recommendations, and the details that make a place feel like yours.", cardTitle: "The high-country route", cardBody: "Seven days through open country and quiet towns.", imageUrl: "https://images.unsplash.com/photo-1501785888041-af3ef285b470?auto=format&fit=crop&w=900&q=85" },
          { kicker: "02 / Stay curious", title: "A guidebook for the in-between.", body: "The best part of a trip is often the stop you did not plan. Leave room for it.", cardTitle: "Notes from the road", cardBody: "Local places, long lunches, and little detours.", imageUrl: "https://images.unsplash.com/photo-1470770841072-f978cf4d019e?auto=format&fit=crop&w=900&q=85" },
          { kicker: "03 / Travel well", title: "Make the journey part of the story.", body: "Travel with more time, more context, and a better sense of the places you pass through.", cardTitle: "Take the scenic route", cardBody: "A slower pace can make all the difference.", imageUrl: "https://images.unsplash.com/photo-1464822759023-fed622ff2c3b?auto=format&fit=crop&w=900&q=85" },
        ],
        gallery: [
          { title: "The open road", description: "Room to wander, and time to notice.", imageUrl: "https://images.unsplash.com/photo-1501785888041-af3ef285b470?auto=format&fit=crop&w=900&q=85" },
          { title: "A quiet escape", description: "A little further from the familiar.", imageUrl: "https://images.unsplash.com/photo-1470770841072-f978cf4d019e?auto=format&fit=crop&w=900&q=85" },
          { title: "Higher ground", description: "A new perspective on the way there.", imageUrl: "https://images.unsplash.com/photo-1464822759023-fed622ff2c3b?auto=format&fit=crop&w=900&q=85" },
        ],
      },
      theme: { primaryColor: "#ed5d32", backgroundColor: "#f6f1e8", borderRadius: "2px", fontFamily: "Inter, sans-serif" },
    },
  },
  {
    id: "brightline-pricing",
    name: "Brightline Pricing",
    category: "COMPONENT",
    summary: "A conversion-focused plan card with a clear price, feature hierarchy, and CTA.",
    language: "Aurora glass",
    prompt: "Design a pricing card for Brightline with an emphasized premium plan, a clear price, helpful feature list, and a confident call to action.",
    specification: {
      type: ComponentType.COMPONENT,
      properties: {
        variant: "pricing",
        eyebrow: "Brightline / Pro",
        title: "Make room for your best work.",
        description: "Everything you need to bring ambitious ideas into focus.",
        label: "Most popular",
        value: "$24 / month",
        actionLabel: "Start your free trial",
        items: [
          { title: "Unlimited projects", description: "Keep every idea moving." },
          { title: "Shared team spaces", description: "Bring collaborators into the work." },
          { title: "Priority support", description: "Help when you need it." },
        ],
      },
      theme: { primaryColor: "#6d5dfc", backgroundColor: "#f1efff", borderRadius: "20px", fontFamily: "Inter, sans-serif" },
    },
  },
  {
    id: "pulse-metric",
    name: "Pulse Metric",
    category: "COMPONENT",
    summary: "A compact KPI card with an animated value and a concise explanation.",
    language: "Minimal",
    prompt: "Design a compact metric card for a product analytics dashboard showing a strong conversion improvement, context, and a simple trend.",
    specification: {
      type: ComponentType.COMPONENT,
      properties: {
        variant: "stat",
        eyebrow: "This month",
        title: "Activation rate",
        description: "More people are reaching their first meaningful moment.",
        label: "Product health",
        value: "68.4%",
        actionLabel: "View report",
        items: [{ title: "Up 12.8%", description: "Compared with the previous month." }],
      },
      theme: { primaryColor: "#07846f", backgroundColor: "#effaf6", borderRadius: "18px", fontFamily: "Inter, sans-serif" },
    },
  },
  {
    id: "northstar-quote",
    name: "Northstar Testimonial",
    category: "COMPONENT",
    summary: "A polished customer story with a quote, rating, and attribution.",
    language: "Editorial",
    prompt: "Design a customer testimonial card for Northstar Analytics with an expressive quote, five-star rating, and named product leader attribution.",
    specification: {
      type: ComponentType.COMPONENT,
      properties: {
        variant: "testimonial",
        eyebrow: "Customer story",
        title: "“We finally have a shared picture of what matters.”",
        description: "The team spends less time reconciling numbers and more time making confident decisions.",
        label: "Avery Morgan · VP of Product",
        actionLabel: "Read the story",
      },
      theme: { primaryColor: "#5568c7", backgroundColor: "#f4f6ff", borderRadius: "18px", fontFamily: "Georgia, serif" },
    },
  },
  {
    id: "soundwave-navigation",
    name: "Soundwave Navigation",
    category: "COMPONENT",
    summary: "A high-contrast product navigation bar with a clear trial action.",
    language: "Dark mode",
    prompt: "Create a responsive navigation bar for Soundwave with a brand, Discover, Library, Podcasts links, and a clear trial action.",
    specification: {
      type: ComponentType.NAVBAR,
      properties: {
        brand: "SOUNDWAVE",
        links: [{ label: "Discover", href: "/" }, { label: "Library", href: "/library" }, { label: "Podcasts", href: "/podcasts" }],
      },
      theme: { primaryColor: "#a78bfa", backgroundColor: "#111827", borderRadius: "12px", fontFamily: "Inter, sans-serif" },
    },
  },
  {
    id: "soft-focus-motion",
    name: "Soft Focus Motion",
    category: "COMPONENT",
    summary: "A restrained loading and hover motion recipe with reduced-motion support.",
    language: "Motion",
    prompt: "Design a subtle loading and hover animation for a small notification card with a quick easing curve and accessible reduced-motion behavior.",
    specification: {
      type: ComponentType.ANIMATION,
      properties: { target: ".card", trigger: "hover", durationMs: 480, easing: "ease-out" },
      theme: { primaryColor: "#e87848", backgroundColor: "#fff8f3", borderRadius: "14px", fontFamily: "Inter, sans-serif" },
    },
  },
  {
    id: "coastal-design-tokens",
    name: "Coastal Design Tokens",
    category: "COMPONENT",
    summary: "A reusable color, type, spacing, and surface language for a travel brand.",
    language: "Design system",
    prompt: "Create a visual design system for a boutique travel company with a warm coastal palette, readable typography, spacing, and surface tokens.",
    specification: {
      type: ComponentType.THEME,
      properties: { tokens: { spacing: "8px", surface: "#f8f2e8", accent: "#147d83", radius: "16px" } },
      theme: { primaryColor: "#147d83", backgroundColor: "#f8f2e8", borderRadius: "16px", fontFamily: "Inter, sans-serif" },
    },
  },
];

/** Provides curated, rendered design starters without saving them to a user's library. */
export class DesignStarterService {
  constructor(private readonly preview: PreviewService) {}

  listStarters(): DesignStarter[] {
    return STARTERS.map((starter) => ({
      ...starter,
      previewHtml: this.preview.createPreview(starter.specification).html,
    }));
  }
}
