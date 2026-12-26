/**
 * ============================================================================
 * ROLE    : Curated design knowledge (the "textbook" the AI learns from)
 * LAYER   : AI Generation Pipeline (retrieval)
 *
 * Each entry is a hand-written, production-quality ComponentSpec plus a
 * description and tags. DesignKnowledgeService embeds the text, stores the
 * vectors, and at generation time retrieves the closest examples and hands them
 * to the model as few-shot references. Adding knowledge = adding an entry here;
 * it is re-embedded automatically at next start-up (content hash changes).
 *
 * Writing rules for new entries
 *   - Copy is specific and believable for one concrete business, never lorem ipsum.
 *   - Colors are six-digit hex with accessible contrast; fonts use letters/digits/commas.
 *   - Only use properties the renderers understand (see ComponentTypeRouter schemas).
 *   - Prefer varied visual styles, section layouts and optional blocks.
 * ============================================================================
 */
import { ComponentSpec } from "../domain/models";
import { ComponentType } from "../domain/enums";

export interface DesignExample {
  /** Stable id; changing it creates a new embedding row. */
  id: string;
  title: string;
  componentType: ComponentType;
  tags: string[];
  /** What the design is and why it works; embedded together with the tags. */
  description: string;
  specification: ComponentSpec;
}

const unsplash = (id: string, width = 1200) => `https://images.unsplash.com/photo-${id}?auto=format&fit=crop&w=${width}&q=80`;

export const DESIGN_EXAMPLES: DesignExample[] = [
  {
    id: "page-saas-glass",
    title: "Analytics SaaS landing page (glass)",
    componentType: ComponentType.PAGE,
    tags: ["saas", "software", "analytics", "dashboard", "startup", "landing page", "glass", "glassmorphism", "b2b", "pricing", "faq"],
    description: "Complete landing page for a B2B analytics product. Frosted glass surfaces over a soft blue palette, a benefit-led headline, stats strip for credibility, alternating feature sections, three-tier pricing with a highlighted plan and an FAQ that removes purchase doubts.",
    specification: {
      type: ComponentType.PAGE,
      theme: { primaryColor: "#3b5bdb", backgroundColor: "#eef2ff", borderRadius: "14px", fontFamily: "Inter, Helvetica, sans-serif" },
      properties: {
        brand: "Northbeam", eyebrow: "Revenue analytics for product teams", title: "See which features actually grow revenue.",
        subtitle: "Connect your product data in minutes and watch every release, experiment and campaign tied back to dollars.",
        ctaLabel: "Start free trial", secondaryCtaLabel: "Book a demo", visualStyle: "GLASS", backgroundPattern: "NONE", heroLayout: "SPLIT",
        imageUrl: unsplash("1498050108023-c5249f4df085"),
        navLinks: [{ label: "Features", href: "#features" }, { label: "Results", href: "#stats" }, { label: "Pricing", href: "#pricing" }, { label: "FAQ", href: "#faq" }],
        stats: [{ value: "38%", label: "faster decisions on average" }, { value: "12 min", label: "typical setup time" }, { value: "SOC 2", label: "audited security" }],
        sections: [
          { kicker: "Attribution", title: "Every release, traced to revenue.", body: "Northbeam links feature usage to account value so you can stop guessing which roadmap bets paid off.", cardTitle: "Feature-level impact", cardBody: "Compare cohorts before and after any launch.", layout: "SPLIT" },
          { kicker: "Experiments", title: "Run tests your finance team trusts.", body: "Built-in guardrails and confidence ranges mean results are ready to present, not to debate.", cardTitle: "Guardrail metrics", cardBody: "Automatically pause tests that hurt retention.", layout: "REVERSE" },
          { kicker: "Alerts", title: "Know the moment a metric moves.", body: "Plain-language alerts land in Slack with the likely cause attached.", cardTitle: "Explained anomalies", cardBody: "Spot drops before customers notice.", layout: "CENTERED" },
        ],
        pricing: [
          { name: "Starter", price: "$0", period: "/mo", features: ["1 workspace", "Core dashboards", "Community support"], ctaLabel: "Start free" },
          { name: "Growth", price: "$79", period: "/mo", highlighted: true, features: ["Unlimited dashboards", "Experiment engine", "Slack alerts", "Priority support"], ctaLabel: "Start free trial" },
          { name: "Scale", price: "Custom", features: ["SSO and audit logs", "Dedicated success manager", "Custom data retention"], ctaLabel: "Talk to sales" },
        ],
        faq: [
          { question: "Do I need an engineer to set it up?", answer: "No. Most teams connect their warehouse and finish onboarding in about twelve minutes." },
          { question: "Where is my data stored?", answer: "In your own warehouse. Northbeam only queries it with read-only access." },
          { question: "Can I cancel any time?", answer: "Yes. Plans are monthly and you can export everything before you leave." },
        ],
        footerNote: "© Northbeam Analytics. Built for teams who ship.", footerLinks: [{ label: "Privacy", href: "#contact" }, { label: "Security", href: "#faq" }],
      },
    },
  },
  {
    id: "page-restaurant-editorial",
    title: "Fine-dining restaurant (editorial)",
    componentType: ComponentType.PAGE,
    tags: ["restaurant", "food", "dining", "cafe", "menu", "hospitality", "editorial", "serif", "gallery", "reservation", "warm"],
    description: "Elegant restaurant website in an editorial style: warm paper background, serif typography, generous whitespace, a photo gallery and a reservation call to action. Copy is sensory and specific to the cuisine.",
    specification: {
      type: ComponentType.PAGE,
      theme: { primaryColor: "#9a3412", backgroundColor: "#faf6ef", borderRadius: "4px", fontFamily: "Georgia, Times New Roman, serif" },
      properties: {
        brand: "Osteria Luna", eyebrow: "Seasonal Italian kitchen - Lisbon", title: "Slow food, cooked over open fire.",
        subtitle: "Handmade pasta, market vegetables and a wine list written by the people who pour it.",
        ctaLabel: "Reserve a table", secondaryCtaLabel: "View the menu", visualStyle: "EDITORIAL", backgroundPattern: "NONE", heroLayout: "SPLIT",
        imageUrl: unsplash("1414235077428-338989a2e8c0"),
        navLinks: [{ label: "Our story", href: "#about" }, { label: "Menu", href: "#features" }, { label: "Gallery", href: "#gallery" }, { label: "Visit", href: "#contact" }],
        sections: [
          { kicker: "The kitchen", title: "Fire, flour and patience.", body: "Every plate starts with ingredients from farms within an hour of the restaurant, finished over oak and olive wood.", cardTitle: "Tasting menu", cardBody: "Five courses, changing with the market.", imageUrl: unsplash("1517248135467-4c7edcad34c4", 900), layout: "SPLIT" },
          { kicker: "The cellar", title: "Wines with a point of view.", body: "Small growers, natural methods and bottles you will not find in the supermarket.", cardTitle: "Pairings", cardBody: "Optional pairing with every course.", layout: "REVERSE" },
        ],
        gallery: [
          { title: "Hand-rolled tagliatelle", description: "With slow-cooked ragu", imageUrl: unsplash("1517248135467-4c7edcad34c4", 800) },
          { title: "The dining room", description: "Candlelit, seats thirty", imageUrl: unsplash("1414235077428-338989a2e8c0", 800) },
          { title: "Wood-fired oven", description: "Lit every afternoon", imageUrl: unsplash("1414235077428-338989a2e8c0", 700) },
        ],
        testimonials: [{ quote: "The best meal we had all year - unfussy, generous and unforgettable.", author: "Marta S.", role: "Guest, October" }],
        footerNote: "Rua das Flores 12, Lisbon - Tue to Sun, 18:00 to 23:00", footerLinks: [{ label: "Private dining", href: "#contact" }, { label: "Gift cards", href: "#contact" }],
      },
    },
  },
  {
    id: "page-portfolio-brutalist",
    title: "Designer portfolio (neo-brutalist)",
    componentType: ComponentType.PAGE,
    tags: ["portfolio", "designer", "freelancer", "creative", "brutalist", "neo-brutalist", "bold", "personal website", "agency", "case studies"],
    description: "Loud, confident portfolio in a neo-brutalist style: hard borders, offset shadows, uppercase headline, a striped background and short punchy copy that sells the designer's point of view.",
    specification: {
      type: ComponentType.PAGE,
      theme: { primaryColor: "#ff3d00", backgroundColor: "#fff8e1", borderRadius: "0px", fontFamily: "Arial Black, Helvetica, sans-serif" },
      properties: {
        brand: "Maya Okoro", eyebrow: "Brand and product designer", title: "I make small companies look unmissable.",
        subtitle: "Ten years of identity, packaging and web work for founders who would rather be remembered than liked.",
        ctaLabel: "See the work", secondaryCtaLabel: "Say hello", visualStyle: "BRUTALIST", backgroundPattern: "STRIPES", heroLayout: "CENTERED",
        navLinks: [{ label: "Work", href: "#features" }, { label: "About", href: "#about" }, { label: "Contact", href: "#contact" }],
        stats: [{ value: "60+", label: "brands launched" }, { value: "9", label: "years independent" }, { value: "4", label: "design awards" }],
        sections: [
          { kicker: "Case 01", title: "Loam Coffee - from zero to shelf.", body: "Naming, identity and packaging for a roaster that sold out its first run in a week.", cardTitle: "Packaging system", cardBody: "Six SKUs, one bold grid.", layout: "SPLIT" },
          { kicker: "Case 02", title: "Pulse Health - an app people open daily.", body: "A friendlier visual language for a medication reminder product used by 200,000 people.", cardTitle: "Product design", cardBody: "From research to shipped UI.", layout: "REVERSE" },
          { kicker: "About", title: "Strategy first, pixels second.", body: "I work directly with founders in short, focused sprints so decisions stay fast and the work stays sharp.", cardTitle: "How I work", cardBody: "Two-week sprints, fixed price.", layout: "CENTERED" },
        ],
        footerNote: "Booking projects for next quarter.", footerLinks: [{ label: "Instagram", href: "#contact" }, { label: "Email", href: "#contact" }],
      },
    },
  },
  {
    id: "page-skincare-aurora",
    title: "Skincare brand storefront (aurora)",
    componentType: ComponentType.PAGE,
    tags: ["ecommerce", "store", "shop", "skincare", "beauty", "cosmetics", "fashion", "brand", "aurora", "gradient", "testimonials", "product"],
    description: "Soft, luminous storefront landing page for a skincare label: aurora gradients, airy typography, product benefits instead of feature lists, social proof and a gentle conversion path.",
    specification: {
      type: ComponentType.PAGE,
      theme: { primaryColor: "#c026d3", backgroundColor: "#fdf4ff", borderRadius: "22px", fontFamily: "Poppins, Helvetica, sans-serif" },
      properties: {
        brand: "Lumera", eyebrow: "Clean skincare, clinically tested", title: "Skin that looks like itself, on its best day.",
        subtitle: "Three gentle formulas, no fragrance, no filler - designed with dermatologists for sensitive skin.",
        ctaLabel: "Shop the ritual", secondaryCtaLabel: "Take the skin quiz", visualStyle: "AURORA", backgroundPattern: "NONE", heroLayout: "SPLIT",
        imageUrl: unsplash("1556228578-0d85b1a4d571"),
        navLinks: [{ label: "Ritual", href: "#features" }, { label: "Ingredients", href: "#about" }, { label: "Reviews", href: "#testimonials" }, { label: "FAQ", href: "#faq" }],
        stats: [{ value: "4.8/5", label: "average review score" }, { value: "92%", label: "saw calmer skin in 4 weeks*" }, { value: "0", label: "synthetic fragrance" }],
        sections: [
          { kicker: "Cleanse", title: "A cleanser that leaves nothing behind.", body: "Amino-acid surfactants lift makeup and SPF without stripping the skin barrier.", cardTitle: "Gentle Gel Cleanser", cardBody: "For morning and night.", layout: "SPLIT" },
          { kicker: "Treat", title: "Calm, hydrate, repeat.", body: "Niacinamide and ceramides work together to soften redness and keep moisture in.", cardTitle: "Barrier Serum", cardBody: "One pump is enough.", layout: "REVERSE" },
        ],
        testimonials: [
          { quote: "My skin has never been this calm. I stopped needing five products.", author: "Jenna R.", role: "Verified buyer" },
          { quote: "No stinging, no breakouts, and it layers perfectly under SPF.", author: "Amir K.", role: "Verified buyer" },
        ],
        faq: [{ question: "Is it safe for sensitive skin?", answer: "Every formula is fragrance-free and patch-tested on sensitive skin panels." }, { question: "How fast is shipping?", answer: "Orders ship within 24 hours and arrive in 2 to 4 days." }],
        footerNote: "*Self-assessed in a 4-week consumer study.", footerLinks: [{ label: "Shipping", href: "#faq" }, { label: "Returns", href: "#faq" }],
      },
    },
  },
  {
    id: "page-fitness-bold",
    title: "Gym and fitness studio landing page",
    componentType: ComponentType.PAGE,
    tags: ["fitness", "gym", "workout", "training", "health", "sports", "membership", "pricing", "dark", "energetic", "bold"],
    description: "High-energy gym landing page: dark navy palette with a vivid lime accent, a centered hero that sells the transformation, concrete class benefits, membership pricing and an unmistakable join call to action.",
    specification: {
      type: ComponentType.PAGE,
      theme: { primaryColor: "#65a30d", backgroundColor: "#0f172a", borderRadius: "10px", fontFamily: "Montserrat, Helvetica, sans-serif" },
      properties: {
        brand: "IRONHOUSE", eyebrow: "Strength and conditioning - Karachi", title: "Train like it matters.",
        subtitle: "Small-group coaching, honest programming and a community that shows up at 6 a.m.",
        ctaLabel: "Claim your free week", secondaryCtaLabel: "See class times", visualStyle: "STANDARD", backgroundPattern: "NONE", heroLayout: "CENTERED",
        imageUrl: unsplash("1571019613454-1cb2f99b2d8b"),
        navLinks: [{ label: "Classes", href: "#features" }, { label: "Coaches", href: "#about" }, { label: "Membership", href: "#pricing" }, { label: "Join", href: "#contact" }],
        stats: [{ value: "12", label: "weekly classes" }, { value: "6:1", label: "athlete to coach ratio" }, { value: "900+", label: "members trained" }],
        sections: [
          { kicker: "Strength", title: "Progressive programming, not random workouts.", body: "Every class follows a 12-week plan so you can see the numbers climb.", cardTitle: "Barbell Club", cardBody: "Technique first, then load.", layout: "SPLIT" },
          { kicker: "Conditioning", title: "Sweat with a plan.", body: "Short, scalable sessions that build engine without wrecking recovery.", cardTitle: "Metcon", cardBody: "Scaled for every level.", layout: "REVERSE" },
        ],
        pricing: [
          { name: "Drop-in", price: "$12", period: "/class", features: ["Any open class", "No contract"], ctaLabel: "Book a class" },
          { name: "Unlimited", price: "$69", period: "/mo", highlighted: true, features: ["All classes", "Free coach check-in", "Member events"], ctaLabel: "Join now" },
        ],
        footerNote: "Open 5:30 to 21:00 - Mon to Sat", footerLinks: [{ label: "Timetable", href: "#features" }, { label: "Contact", href: "#contact" }],
      },
    },
  },
  {
    id: "page-nonprofit-warm",
    title: "Nonprofit or education campaign page",
    componentType: ComponentType.PAGE,
    tags: ["nonprofit", "charity", "education", "school", "ngo", "donation", "community", "campaign", "impact", "warm", "trust"],
    description: "Trust-building campaign page for a nonprofit: warm palette, an emotional but honest headline, measurable impact figures, transparent use-of-funds sections, stories from the community and a clear donate action.",
    specification: {
      type: ComponentType.PAGE,
      theme: { primaryColor: "#0f766e", backgroundColor: "#f0fdfa", borderRadius: "16px", fontFamily: "Nunito, Helvetica, sans-serif" },
      properties: {
        brand: "Bright Futures", eyebrow: "Education for every child", title: "A school year costs less than you think.",
        subtitle: "For $120 you can keep a child in class for twelve months - books, meals and a trained teacher included.",
        ctaLabel: "Sponsor a student", secondaryCtaLabel: "See where it goes", visualStyle: "STANDARD", backgroundPattern: "NONE", heroLayout: "SPLIT",
        imageUrl: unsplash("1469474968028-56623f02e42e"),
        navLinks: [{ label: "Impact", href: "#stats" }, { label: "Programs", href: "#features" }, { label: "Stories", href: "#testimonials" }, { label: "Give", href: "#contact" }],
        stats: [{ value: "14,000", label: "students supported" }, { value: "86", label: "partner schools" }, { value: "91%", label: "of every dollar funds programs" }],
        sections: [
          { kicker: "Programs", title: "Teachers, textbooks and a hot meal.", body: "We fund the three things that keep children enrolled: qualified teachers, learning materials and daily nutrition.", cardTitle: "Full-year sponsorship", cardBody: "Covers one student for 12 months.", layout: "SPLIT" },
          { kicker: "Transparency", title: "You can follow every rupee.", body: "Each sponsor receives quarterly updates and an annual financial report audited by an independent firm.", cardTitle: "Open books", cardBody: "Reports published every year.", layout: "CENTERED" },
        ],
        testimonials: [{ quote: "My daughter now reads to the whole family. We never dreamed of this.", author: "Rukhsana B.", role: "Parent, Lahore" }],
        faq: [{ question: "Is my donation tax deductible?", answer: "Yes. You receive a receipt by email immediately after giving." }, { question: "Can I stop at any time?", answer: "Monthly sponsors can pause or cancel from their account in one click." }],
        footerNote: "Registered charity. Annual report available on request.", footerLinks: [{ label: "Reports", href: "#faq" }, { label: "Volunteer", href: "#contact" }],
      },
    },
  },
  {
    id: "page-agency-dots",
    title: "Creative agency landing page (dark, dotted)",
    componentType: ComponentType.PAGE,
    tags: ["agency", "studio", "marketing", "consulting", "dark mode", "dark", "dots", "tech", "modern", "services", "case study"],
    description: "Sleek dark agency site with a dotted background, a confident one-line positioning statement, services presented as outcomes, proof points and a single focused contact call to action.",
    specification: {
      type: ComponentType.PAGE,
      theme: { primaryColor: "#a78bfa", backgroundColor: "#111827", borderRadius: "12px", fontFamily: "Space Grotesk, Helvetica, sans-serif" },
      properties: {
        brand: "Parallel Studio", eyebrow: "Digital product agency", title: "We build products people can't stop using.",
        subtitle: "Strategy, design and engineering in one small team - from first sketch to scale.",
        ctaLabel: "Start a project", secondaryCtaLabel: "Our process", visualStyle: "STANDARD", backgroundPattern: "DOTS", heroLayout: "CENTERED",
        imageUrl: unsplash("1522071820081-009f0129c71c"),
        navLinks: [{ label: "Services", href: "#features" }, { label: "Process", href: "#about" }, { label: "Results", href: "#stats" }, { label: "Contact", href: "#contact" }],
        stats: [{ value: "40+", label: "products shipped" }, { value: "3x", label: "average growth in activation" }, { value: "2 wks", label: "to a working prototype" }],
        sections: [
          { kicker: "Design", title: "Interfaces that feel obvious.", body: "Research-backed design systems that make complex software feel simple.", cardTitle: "Product design", cardBody: "Discovery to high-fidelity.", layout: "SPLIT" },
          { kicker: "Engineering", title: "Code your team will want to inherit.", body: "Typed, tested, documented - delivered with the pipelines to ship daily.", cardTitle: "Full-stack builds", cardBody: "Web, mobile and APIs.", layout: "REVERSE" },
          { kicker: "Growth", title: "Launch, measure, improve.", body: "We instrument everything so each release teaches you something.", cardTitle: "Analytics setup", cardBody: "Clear funnels from day one.", layout: "CENTERED" },
        ],
        footerNote: "Booking new projects for next month.", footerLinks: [{ label: "Careers", href: "#contact" }, { label: "Journal", href: "#about" }],
      },
    },
  },
  {
    id: "form-login-minimal",
    title: "Sign-in form (clean)",
    componentType: ComponentType.FORM,
    tags: ["login", "sign in", "authentication", "account", "password", "email", "returning user", "minimal"],
    description: "Calm sign-in form: clear heading, two labelled fields, remember-me and a forgot-password affordance, one strong primary button.",
    specification: {
      type: ComponentType.FORM,
      theme: { primaryColor: "#2563eb", backgroundColor: "#f8fafc", borderRadius: "12px", fontFamily: "Inter, Helvetica, sans-serif" },
      properties: {
        mode: "login", title: "Welcome back", subtitle: "Sign in to continue to your workspace.",
        fields: [{ name: "email", label: "Work email", type: "email", required: true }, { name: "password", label: "Password", type: "password", required: true }],
        submitLabel: "Sign in", secondaryLabel: "Forgot your password?",
      },
    },
  },
  {
    id: "form-signup-trial",
    title: "Create account / free trial form",
    componentType: ComponentType.FORM,
    tags: ["signup", "sign up", "register", "create account", "trial", "onboarding", "registration", "join"],
    description: "Low-friction sign-up form asking only for name, email and password, with a reassuring subtitle and terms acceptance.",
    specification: {
      type: ComponentType.FORM,
      theme: { primaryColor: "#7c3aed", backgroundColor: "#faf5ff", borderRadius: "14px", fontFamily: "Inter, Helvetica, sans-serif" },
      properties: {
        mode: "signup", title: "Create your free account", subtitle: "No credit card needed. Upgrade whenever you are ready.",
        fields: [
          { name: "name", label: "Full name", type: "text", required: true }, { name: "email", label: "Email address", type: "email", required: true },
          { name: "password", label: "Password (8+ characters)", type: "password", required: true }, { name: "terms", label: "I agree to the Terms and Privacy Policy", type: "checkbox", required: true },
        ],
        submitLabel: "Create account", secondaryLabel: "Already have an account? Sign in",
      },
    },
  },
  {
    id: "form-contact-support",
    title: "Contact and support request form",
    componentType: ComponentType.FORM,
    tags: ["contact", "support", "enquiry", "message", "help", "feedback", "get in touch", "inquiry"],
    description: "Friendly contact form that sets response-time expectations and asks only for what a reply needs: name, email, topic and message.",
    specification: {
      type: ComponentType.FORM,
      theme: { primaryColor: "#0f766e", backgroundColor: "#f0fdfa", borderRadius: "10px", fontFamily: "Nunito, Helvetica, sans-serif" },
      properties: {
        mode: "form", title: "Talk to a human", subtitle: "Tell us what you need - we reply within one business day.",
        fields: [
          { name: "name", label: "Your name", type: "text", required: true }, { name: "email", label: "Email address", type: "email", required: true },
          { name: "phone", label: "Phone (optional)", type: "tel", required: false }, { name: "message", label: "How can we help?", type: "text", required: true },
        ],
        submitLabel: "Send message",
      },
    },
  },
  {
    id: "form-booking-reservation",
    title: "Booking or reservation form",
    componentType: ComponentType.FORM,
    tags: ["booking", "reservation", "appointment", "schedule", "restaurant", "salon", "clinic", "date", "reserve a table"],
    description: "Reservation form with the exact fields a venue needs: name, phone, date and party size, and a confirmation-oriented button label.",
    specification: {
      type: ComponentType.FORM,
      theme: { primaryColor: "#9a3412", backgroundColor: "#faf6ef", borderRadius: "6px", fontFamily: "Georgia, Times New Roman, serif" },
      properties: {
        mode: "form", title: "Reserve your table", subtitle: "We will confirm by message within the hour.",
        fields: [
          { name: "name", label: "Name", type: "text", required: true }, { name: "phone", label: "Mobile number", type: "tel", required: true },
          { name: "date", label: "Date", type: "date", required: true }, { name: "guests", label: "Number of guests", type: "number", required: true },
        ],
        submitLabel: "Request reservation",
      },
    },
  },
  {
    id: "navbar-saas-header",
    title: "Product navigation bar with call to action",
    componentType: ComponentType.NAVBAR,
    tags: ["navbar", "navigation", "header", "menu", "top bar", "links", "saas", "website header", "cta"],
    description: "Compact top navigation: brand on the left, four clear section links and a highlighted call-to-action as the final item.",
    specification: {
      type: ComponentType.NAVBAR,
      theme: { primaryColor: "#2563eb", backgroundColor: "#f1f5f9", borderRadius: "12px", fontFamily: "Inter, Helvetica, sans-serif" },
      properties: { brand: "Northbeam", links: [{ label: "Product", href: "#features" }, { label: "Pricing", href: "#pricing" }, { label: "Customers", href: "#testimonials" }, { label: "Docs", href: "#faq" }, { label: "Get started", href: "#contact" }] },
    },
  },
  {
    id: "component-pricing-card",
    title: "Highlighted pricing plan card",
    componentType: ComponentType.COMPONENT,
    tags: ["pricing", "plan", "subscription", "price card", "tier", "billing", "card", "saas"],
    description: "A single pricing card: plan name as eyebrow, big price value, a short description and four concrete inclusions with one decisive button.",
    specification: {
      type: ComponentType.COMPONENT,
      theme: { primaryColor: "#4f46e5", backgroundColor: "#eef2ff", borderRadius: "20px", fontFamily: "Inter, Helvetica, sans-serif" },
      properties: {
        variant: "pricing", eyebrow: "Growth plan", title: "For teams that ship weekly", value: "$79/mo", description: "Everything you need to measure and improve each release.",
        items: [{ title: "Unlimited dashboards" }, { title: "Experiment engine" }, { title: "Slack and email alerts" }, { title: "Priority support" }], actionLabel: "Start free trial",
      },
    },
  },
  {
    id: "component-testimonial-card",
    title: "Customer testimonial card",
    componentType: ComponentType.COMPONENT,
    tags: ["testimonial", "review", "quote", "social proof", "customer story", "card", "feedback"],
    description: "A believable testimonial: a specific outcome in the customer's own words, attributed with name and role, framed with a star rating.",
    specification: {
      type: ComponentType.COMPONENT,
      theme: { primaryColor: "#db2777", backgroundColor: "#fdf2f8", borderRadius: "22px", fontFamily: "Poppins, Helvetica, sans-serif" },
      properties: { variant: "testimonial", eyebrow: "Customer story", title: "We cut onboarding time in half.", description: "Within a month our support tickets dropped by a third and new hires were productive by their second week. - Priya N., Head of Operations at Harbor Logistics" },
    },
  },
  {
    id: "component-stat-card",
    title: "Key metric / statistic card",
    componentType: ComponentType.COMPONENT,
    tags: ["stat", "metric", "kpi", "number", "dashboard widget", "statistic", "growth", "card"],
    description: "Dashboard-style metric card: one oversized number, a plain-language label and context bullets explaining the change.",
    specification: {
      type: ComponentType.COMPONENT,
      theme: { primaryColor: "#059669", backgroundColor: "#ecfdf5", borderRadius: "18px", fontFamily: "Inter, Helvetica, sans-serif" },
      properties: {
        variant: "stat", eyebrow: "Monthly active users", title: "Growth is accelerating", value: "48.2K", description: "Up 18% compared with last month.",
        items: [{ title: "Returning users", description: "61% of the total" }, { title: "New sign-ups", description: "+3,240 this month" }],
      },
    },
  },
  {
    id: "component-feature-card",
    title: "Feature highlight card with action",
    componentType: ComponentType.COMPONENT,
    tags: ["feature", "benefit", "card", "hero section", "call to action", "highlight", "product", "banner"],
    description: "Feature card that leads with the benefit, lists three tangible capabilities and ends with a clear next step.",
    specification: {
      type: ComponentType.COMPONENT,
      theme: { primaryColor: "#0ea5e9", backgroundColor: "#f0f9ff", borderRadius: "18px", fontFamily: "Inter, Helvetica, sans-serif" },
      properties: {
        variant: "feature", eyebrow: "Smart scheduling", title: "Your calendar, finally on your side.", description: "Let the assistant protect focus time and find the best slot for every meeting.",
        items: [{ title: "Focus blocks", description: "Auto-reserved around deep work" }, { title: "Time-zone aware", description: "Suggests fair times for everyone" }, { title: "One-click rescheduling", description: "Invitees pick a new slot themselves" }], actionLabel: "Try it free",
      },
    },
  },
  {
    id: "theme-calm-fintech",
    title: "Trustworthy fintech design tokens",
    componentType: ComponentType.THEME,
    tags: ["theme", "design system", "tokens", "palette", "colors", "typography", "fintech", "finance", "bank", "trust", "blue"],
    description: "Design tokens for a financial product: deep trustworthy blue, a quiet surface, comfortable spacing and a neutral sans-serif for numbers.",
    specification: {
      type: ComponentType.THEME,
      theme: { primaryColor: "#1d4ed8", backgroundColor: "#f8fafc", borderRadius: "10px", fontFamily: "Inter, Helvetica, sans-serif" },
      properties: { tokens: { accent: "#0ea5a4", surface: "#ffffff", spacing: "8px" } },
    },
  },
  {
    id: "animation-card-lift",
    title: "Card lift on hover micro-interaction",
    componentType: ComponentType.ANIMATION,
    tags: ["animation", "hover", "micro-interaction", "motion", "transition", "card", "lift", "easing"],
    description: "Subtle hover feedback: the card rises and brightens over a quick ease-out, signalling interactivity without distracting.",
    specification: {
      type: ComponentType.ANIMATION,
      theme: { primaryColor: "#7c3aed", backgroundColor: "#faf5ff", borderRadius: "14px", fontFamily: "Inter, Helvetica, sans-serif" },
      properties: { target: ".card", trigger: "hover", durationMs: 220, easing: "ease-out" },
    },
  },
  {
    id: "animation-fade-in-load",
    title: "Staggered fade-in on page load",
    componentType: ComponentType.ANIMATION,
    tags: ["animation", "fade", "load", "entrance", "motion", "reveal", "loading", "page transition"],
    description: "Gentle entrance animation: content fades and slides up on load over a relaxed ease, giving the page a polished first impression.",
    specification: {
      type: ComponentType.ANIMATION,
      theme: { primaryColor: "#0891b2", backgroundColor: "#ecfeff", borderRadius: "12px", fontFamily: "Inter, Helvetica, sans-serif" },
      properties: { target: ".hero", trigger: "load", durationMs: 700, easing: "ease-out" },
    },
  },
];
