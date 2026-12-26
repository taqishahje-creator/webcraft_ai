/**
 * Proves the design patterns work: every service runs with FAKE collaborators.
 * Run with:  npm test      (uses Node's built-in test runner, no extra deps)
 */
import test from "node:test";
import assert from "node:assert/strict";
import { GenerationService } from "../src/services/GenerationService";
import { TemplateService } from "../src/services/TemplateService";
import { AuthService } from "../src/services/AuthService";
import { PreviewService } from "../src/services/PreviewService";
import { ComponentTypeRouter } from "../src/ai/ComponentTypeRouter";
import { ResponseParser } from "../src/ai/ResponseParser";
import { PromptBuilder } from "../src/ai/PromptBuilder";
import { SchemaValidator } from "../src/validation/SchemaValidator";
import { RendererRegistry } from "../src/rendering/RendererRegistry";
import { InMemoryDatabaseService } from "../src/persistence/InMemoryDatabaseService";
import { AIProvider } from "../src/ai/AIProvider";
import { MockProvider } from "../src/ai/MockProvider";
import { AdminAuthService } from "../src/services/AdminAuthService";
import { DesignStarterService } from "../src/services/DesignStarterService";
import { ComponentType } from "../src/domain/enums";
import { ParseError, ValidationError, ForbiddenError } from "../src/domain/errors";

const GOOD = JSON.stringify({ type: "FORM", properties: { fields: [] }, theme: {} });

/** A fake Strategy: returns whatever sequence of answers the test gives it. */
const fakeProvider = (...answers: string[]): AIProvider & { calls: number } => ({
  calls: 0,
  async generateStructuredOutput() {
    const text = answers[Math.min(this.calls++, answers.length - 1)];
    return { text, inputTokens: 25, outputTokens: 12 };
  },
});

const makeGeneration = (p: AIProvider) =>
  new GenerationService(p, new ComponentTypeRouter(), new ResponseParser(), new SchemaValidator());

test("Strategy: GenerationService works with any AIProvider", async () => {
  const spec = await makeGeneration(fakeProvider(GOOD)).generateComponent({ prompt: "a login form please" });
  assert.equal(spec.type, ComponentType.FORM);
  assert.equal(spec.theme.primaryColor, "#2563eb"); // missing theme tokens filled by the parser
});

test("Facade: transient failure is retried once, then succeeds", async () => {
  const p = fakeProvider("not json", GOOD);
  await makeGeneration(p).generateComponent({ prompt: "a login form please" });
  assert.equal(p.calls, 2);
});

test("Facade: gives up after retries are exhausted", async () => {
  await assert.rejects(makeGeneration(fakeProvider("bad", "bad")).generateComponent({ prompt: "a login form please" }), ParseError);
});

test("Facade: invalid prompt never reaches the AI", async () => {
  const p = fakeProvider(GOOD);
  await assert.rejects(makeGeneration(p).generateComponent({ prompt: "hi" }), ValidationError);
  assert.equal(p.calls, 0);
});

test("Builder: requires mandatory steps and is side-effect free", () => {
  assert.throws(() => new PromptBuilder().forRequest("x form").buildPrompt(), ValidationError);
  const p = new PromptBuilder().forRequest("login").forComponent(ComponentType.FORM).withStyle("dark").buildPrompt();
  assert.match(p, /Component type: FORM/);
  assert.match(p, /Style preferences: dark/);
});

test("Repository + Facade: TemplateService runs on the in-memory repository", async () => {
  const db = new InMemoryDatabaseService();
  const validator = new SchemaValidator();
  const auth = new AuthService(db, async (t) => (t ? { userId: t } : null));
  const svc = new TemplateService(db, validator, auth, new PreviewService(new RendererRegistry()));

  const alice = await db.saveUser({ name: "A", email: "a@x", createdAt: new Date() });
  const bob = await db.saveUser({ name: "B", email: "b@x", createdAt: new Date() });
  const spec = await makeGeneration(fakeProvider(GOOD)).generateComponent({ prompt: "a login form please" });

  const t = await svc.createTemplate({ userId: alice.id }, { title: "T", specification: spec });
  assert.equal(await db.countVersions(t.id), 1);                       // version snapshot stored
  await assert.rejects(svc.getTemplate({ userId: bob.id }, t.id), ForbiddenError); // private
  await svc.publishTemplate({ userId: alice.id }, t.id);
  assert.equal((await svc.getTemplate({ userId: bob.id }, t.id)).title, "T");       // now public
});

test("Strategy (render): every component type has a renderer", () => {
  const reg = new RendererRegistry();
  for (const type of Object.values(ComponentType)) assert.ok(reg.get(type));
});

test("Validator: rejects unsafe theme CSS and oversized titles", () => {
  const validator = new SchemaValidator();
  assert.throws(() => validator.validateSpecification({
    type: ComponentType.PAGE,
    properties: {},
    theme: { primaryColor: "red;display:none", backgroundColor: "#ffffff", borderRadius: "12px", fontFamily: "Inter, sans-serif" },
  }), ValidationError);
  assert.throws(() => validator.validateTemplate({
    title: "x".repeat(121),
    specification: { type: ComponentType.FORM, properties: {}, theme: { primaryColor: "#2563eb", backgroundColor: "#ffffff", borderRadius: "8px", fontFamily: "Inter, sans-serif" } },
    visibility: "PRIVATE" as any,
    status: "DRAFT" as any,
  }), ValidationError);
});

test("Router: infers pages, focused UI, login forms, and defaults without a type menu", () => {
  const router = new ComponentTypeRouter();
  assert.equal(router.selectComponentType("Build a complete landing page for a design studio"), ComponentType.PAGE);
  assert.equal(router.selectComponentType("A pricing card for a subscription product"), ComponentType.COMPONENT);
  assert.equal(router.selectComponentType("A dedicated login form with email and password"), ComponentType.FORM);
  assert.equal(router.selectComponentType("A distinctive app experience"), ComponentType.PAGE);
});

test("Mock AI challenge prompts cover every supported design type", async () => {
  const generation = makeGeneration(new MockProvider());
  const challenges: Array<[ComponentType, string]> = [
    [ComponentType.PAGE, "Create a complete Pepsi beverage website with a premium glass look and multiple product images."],
    [ComponentType.COMPONENT, "Design a pricing card for an AI writing tool with a clear plan and feature list."],
    [ComponentType.FORM, "Create a friendly signup form for a personal finance app with name, email, and password."],
    [ComponentType.NAVBAR, "Create a responsive navigation bar for a music streaming product with Discover and Library links."],
    [ComponentType.THEME, "Create a visual design system for a boutique travel company with a warm coastal palette."],
    [ComponentType.ANIMATION, "Design a subtle loading and hover animation for a compact notification toast."],
  ];

  for (const [expectedType, prompt] of challenges) {
    const spec = await generation.generateComponent({ prompt });
    assert.equal(spec.type, expectedType, prompt);
  }
});

test("Mock AI keeps the original brand when a chat adds a refinement", async () => {
  const generation = makeGeneration(new MockProvider());
  const spec = await generation.generateComponent({
    prompt: "Initial brief: Create a complete Pepsi beverage website with a premium glass look, black and white stripes, and multiple product images.\nLatest request: Make the hero more minimal while keeping the blue accents.\nKeep the original product and requirements unless changed.",
  });

  assert.equal(spec.type, ComponentType.PAGE);
  assert.equal(spec.properties.brand, "Pepsi");
  assert.equal(spec.properties.visualStyle, "GLASS");
  assert.equal(spec.properties.backgroundPattern, "STRIPES");
});

test("Mock AI preserves a named starter brand when refining its page", async () => {
  const generation = makeGeneration(new MockProvider());
  const spec = await generation.generateComponent({
    prompt: "Starter brief: Create a complete premium beverage launch website for Coastline with a glass aesthetic and a product gallery.\nStarter specification context: {\"type\":\"PAGE\",\"brand\":\"Coastline\",\"title\":\"A slower kind of refreshment.\",\"visualStyle\":\"GLASS\"}\nLatest refinement: Make the hero more minimal and keep the coastal blue accents.\nPreserve the selected starter's brand.",
  });
  assert.equal(spec.type, ComponentType.PAGE);
  assert.equal(spec.properties.brand, "Coastline");
  assert.equal(spec.properties.title, "A slower kind of refreshment.");
  assert.match(JSON.stringify(spec.properties.sections), /Coastline range/);
});

test("Generation usage: returns provider token counts and one generation credit", async () => {
  const result = await makeGeneration(fakeProvider(GOOD)).generateWithUsage({ prompt: "a login form please" });
  assert.equal(result.usage.inputTokens, 25);
  assert.equal(result.usage.outputTokens, 12);
  assert.equal(result.usage.creditsUsed, 1);
});

test("Generation usage includes tokens from a malformed response that is retried", async () => {
  const result = await makeGeneration(fakeProvider("not json", GOOD)).generateWithUsage({ prompt: "a login form please" });
  assert.equal(result.usage.inputTokens, 50);
  assert.equal(result.usage.outputTokens, 24);
});

test("Usage repository: aggregates generation tokens per user", async () => {
  const db = new InMemoryDatabaseService();
  await db.recordUsage("user-a", 20, 10, 1);
  await db.recordUsage("user-a", 35, 15, 1);
  assert.deepEqual(await db.getUsageSummary("user-a"), {
    inputTokens: 55, outputTokens: 25, generations: 2, creditsUsed: 2,
  });
  assert.deepEqual(await db.getUsageSummary("user-b"), {
    inputTokens: 0, outputTokens: 0, generations: 0, creditsUsed: 0,
  });
});

test("Mock AI creates complete animated pages, focused cards, and login forms", async () => {
  const generation = makeGeneration(new MockProvider());
  const preview = new PreviewService(new RendererRegistry());
  const page = await generation.generateComponent({ prompt: "Build a complete landing page for a design studio" });
  const pageHtml = preview.createPreview(page).html;
  assert.equal(page.type, ComponentType.PAGE);
  assert.match(pageHtml, /@keyframes wc-rise/);
  assert.match(pageHtml, /images\.unsplash\.com/);
  assert.match(pageHtml, /prefers-reduced-motion/);

  const card = await generation.generateComponent({ prompt: "A premium pricing card" });
  assert.equal(card.type, ComponentType.COMPONENT);
  assert.match(preview.createPreview(card).html, /class="card pricing"/);

  const login = await generation.generateComponent({ prompt: "A dedicated login form with email and password" });
  const loginHtml = preview.createPreview(login).html;
  assert.equal(login.type, ComponentType.FORM);
  assert.match(loginHtml, /Forgot password/);
  assert.match(loginHtml, /Remember me/);
});

test("Mock AI preserves beverage brand and renders glass stripes with a multi-image gallery", async () => {
  const generation = makeGeneration(new MockProvider());
  const preview = new PreviewService(new RendererRegistry());
  const spec = await generation.generateComponent({
    prompt: "A glass themed premium dashboard with black and white stripe background and the website is about Pepsi drinks and beverages. Include multiple images.",
  });
  const html = preview.createPreview(spec).html;
  const properties = spec.properties;

  assert.equal(spec.type, ComponentType.PAGE);
  assert.equal(properties.brand, "Pepsi");
  assert.equal(properties.visualStyle, "GLASS");
  assert.equal(properties.backgroundPattern, "STRIPES");
  assert.equal((properties.gallery as unknown[]).length, 3);
  assert.match(html, /A brighter kind of refreshment/);
  assert.match(html, /repeating-linear-gradient\(90deg,#101010/);
  assert.match(html, /backdrop-filter:blur/);
  assert.doesNotMatch(html, /Web-Craft AI/);
  assert.doesNotMatch(html, /photo-1513558161293-cdaf765edfd7/);
  assert.ok((html.match(/images\.unsplash\.com/g) ?? []).length >= 6);
});

test("Design starter catalog supplies complete visual previews for pages and components", () => {
  const starters = new DesignStarterService(new PreviewService(new RendererRegistry())).listStarters();
  assert.equal(starters.length, 10);
  assert.equal(starters.filter((starter) => starter.category === "PAGE").length, 4);
  assert.equal(starters.filter((starter) => starter.category === "COMPONENT").length, 6);
  for (const starter of starters) {
    assert.match(starter.previewHtml, /^<!doctype html>/i, starter.name);
    assert.ok(starter.specification.type, starter.name);
  }
  const navigation = starters.find((starter) => starter.id === "soundwave-navigation");
  assert.ok(navigation);
  assert.match(navigation.previewHtml, /SOUNDWAVE/);
  assert.doesNotMatch(navigation.previewHtml, /SOUNDWAVE AI/);
});

test("Animation renderer restricts model CSS values to safe selectors and bounded timing", () => {
  const preview = new PreviewService(new RendererRegistry());
  const html = preview.createPreview({
    type: ComponentType.ANIMATION,
    properties: { target: ".card{background:url(https://example.invalid)", durationMs: 90000, easing: "ease;body" },
    theme: { primaryColor: "#2563eb", backgroundColor: "#ffffff", borderRadius: "8px", fontFamily: "Inter, sans-serif" },
  }).html;
  assert.match(html, /<article class="demo-card"/);
  assert.match(html, /\.animated\{animation:wc-anim 3000ms ease 1\}/);
  assert.doesNotMatch(html, /example\.invalid|ease;body/);
  const unsafeTag = preview.createPreview({
    type: ComponentType.ANIMATION,
    properties: { target: "script", trigger: "hover" },
    theme: { primaryColor: "#2563eb", backgroundColor: "#ffffff", borderRadius: "8px", fontFamily: "Inter, sans-serif" },
  }).html;
  assert.doesNotMatch(unsafeTag, /<script\b/i);
});

test("Animation renderer applies hover motion to the demo and supports keyboard focus", () => {
  const html = new PreviewService(new RendererRegistry()).createPreview({
    type: ComponentType.ANIMATION,
    properties: { target: ".card", trigger: "hover", durationMs: 480, easing: "ease-out" },
    theme: { primaryColor: "#e87848", backgroundColor: "#fff8f3", borderRadius: "14px", fontFamily: "Inter, sans-serif" },
  }).html;
  assert.match(html, /\.card:is\(:hover,:focus-visible\)\{animation:wc-anim 480ms ease-out 1\}/);
  assert.match(html, /class="card"/);
  assert.match(html, /class="card" tabindex="0"/);
  assert.match(html, /from\{opacity:\.75;transform:scale\(\.97\)\}/);
});

test("Theme renderer previews validated tokens and ignores unsafe token values", () => {
  const html = new PreviewService(new RendererRegistry()).createPreview({
    type: ComponentType.THEME,
    properties: { tokens: { accent: "#f00;}</style><script>alert(1)</script>", surface: "#f8f2e8", spacing: "8px" } },
    theme: { primaryColor: "#147d83", backgroundColor: "#f8f2e8", borderRadius: "16px", fontFamily: "Inter, sans-serif" },
  }).html;
  assert.match(html, /Design language \/ tokens/);
  assert.match(html, /Explore the system/);
  assert.doesNotMatch(html, /<script>|alert\(1\)|#f00;/);
});

test("Admin credentials: case-insensitive email, exact password, scrypt hashes supported", () => {
  const plain = new AdminAuthService("admin@example.com", "admin-password");
  assert.equal(plain.verifyCredentials(" ADMIN@example.com ", "admin-password"), true);
  assert.equal(plain.verifyCredentials("other@example.com", "admin-password"), false);
  assert.equal(plain.verifyCredentials("admin@example.com", "wrong-password"), false);
  assert.equal(plain.verifyCredentials(undefined, undefined), false);

  const hash = AdminAuthService.hashPassword("a-long-admin-password");
  assert.match(hash, /^scrypt\$/);
  const hashed = new AdminAuthService("admin@example.com", hash);
  assert.equal(hashed.verifyCredentials("admin@example.com", "a-long-admin-password"), true);
  assert.equal(hashed.verifyCredentials("admin@example.com", "a-long-admin-passwor"), false);
  assert.throws(() => new AdminAuthService("", "x"));
});
