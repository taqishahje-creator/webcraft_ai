import assert from "node:assert/strict";
import test from "node:test";
import { InMemoryDatabaseService } from "../src/persistence/InMemoryDatabaseService";
import { LocalEmbeddingProvider } from "../src/ai/LocalEmbeddingProvider";
import { EmbeddingProvider } from "../src/ai/EmbeddingProvider";
import { DESIGN_EXAMPLES } from "../src/ai/designLibrary";
import { DesignKnowledgeService } from "../src/services/DesignKnowledgeService";
import { GenerationService } from "../src/services/GenerationService";
import { ComponentTypeRouter } from "../src/ai/ComponentTypeRouter";
import { PromptBuilder } from "../src/ai/PromptBuilder";
import { ResponseParser } from "../src/ai/ResponseParser";
import { SchemaValidator } from "../src/validation/SchemaValidator";
import { AIProvider } from "../src/ai/AIProvider";
import { MockProvider } from "../src/ai/MockProvider";
import { RendererRegistry } from "../src/rendering/RendererRegistry";
import { PreviewService } from "../src/services/PreviewService";
import { SessionService } from "../src/services/SessionService";
import { InvitationService } from "../src/services/InvitationService";
import { ConsoleEmailService } from "../src/services/EmailService";
import { FirebaseAuthService, IdentityVerifier } from "../src/services/FirebaseAuthService";
import { UserAdminService } from "../src/services/UserAdminService";
import { UsageService } from "../src/services/UsageService";
import { RequirementsService } from "../src/services/RequirementsService";
import { AuthService } from "../src/services/AuthService";
import { PlacementService, isSafeSelector, outlineHtml, pathMatches } from "../src/services/PlacementService";
import { SiteService, normalizeDomain } from "../src/services/SiteService";
import { isBlockedAddress } from "../src/services/SafeHttpFetcher";
import { ComponentType, InvitationStatus, UserRole } from "../src/domain/enums";
import { ComponentSpec } from "../src/domain/models";
import { PageRenderer } from "../src/rendering/PageRenderer";

const newUser = (db: InMemoryDatabaseService, email: string, role = UserRole.STANDARD_USER) =>
  db.saveUser({ name: email.split("@")[0], email, role, dataRetention: "USER_CONTROLLED", createdAt: new Date() });

const formSpec = (title: string): ComponentSpec => ({
  type: ComponentType.FORM, properties: { title },
  theme: { primaryColor: "#112233", backgroundColor: "#ffffff", borderRadius: "8px", fontFamily: "Inter" },
});

// ---------------------------------------------------------------- design library / RAG

test("every curated design example is valid and renders with its own renderer", () => {
  const validator = new SchemaValidator();
  const preview = new PreviewService(new RendererRegistry());
  const ids = new Set<string>();
  for (const example of DESIGN_EXAMPLES) {
    assert.ok(!ids.has(example.id), `duplicate id ${example.id}`);
    ids.add(example.id);
    assert.doesNotThrow(() => validator.validateSpecification(example.specification), example.id);
    assert.equal(example.specification.type, example.componentType);
    const html = preview.createPreview(example.specification).html;
    assert.match(html, /<html/);
    assert.doesNotMatch(html, /undefined|\[object Object\]/, example.id);
  }
  assert.ok(DESIGN_EXAMPLES.filter((e) => e.componentType === ComponentType.PAGE).length >= 5);
});

test("retrieval returns same-type, relevant references and seeds only once", async () => {
  const db = new InMemoryDatabaseService();
  const local = new LocalEmbeddingProvider();
  let embedded = 0;
  const counting: EmbeddingProvider = {
    name: local.name, dimensions: local.dimensions,
    embed: async (texts, purpose) => { embedded += texts.length; return local.embed(texts, purpose); },
  };
  const knowledge = new DesignKnowledgeService(db, counting);
  const refs = await knowledge.retrieve({ prompt: "a sign in form with email and password", type: ComponentType.FORM });
  assert.ok(refs.length > 0 && refs.every((r) => r.specification.type === ComponentType.FORM));
  assert.match(refs[0].title, /sign-in|login/i);

  const pages = await knowledge.retrieve({ prompt: "website for an italian restaurant with menu and reservations", type: ComponentType.PAGE });
  assert.equal(pages.length, 3);
  assert.match(pages[0].title, /restaurant/i);

  const afterFirst = embedded;
  await new DesignKnowledgeService(db, counting).ensureSeeded();
  assert.equal(embedded, afterFirst, "unchanged library must not be re-embedded");
});

test("a user's saved designs inspire only that user", async () => {
  const db = new InMemoryDatabaseService();
  const knowledge = new DesignKnowledgeService(db, new LocalEmbeddingProvider());
  const alice = await newUser(db, "alice@x.com");
  const bob = await newUser(db, "bob@x.com");
  const template = await db.saveTemplate({
    ownerId: alice.id, title: "Zebra Crossing Contact", componentType: ComponentType.FORM, visibility: "PRIVATE" as never, status: "DRAFT" as never,
    specification: formSpec("Zebra crossing zebra contact"), createdAt: new Date(),
  });
  await knowledge.indexTemplate(template);
  const query = { prompt: "zebra crossing zebra contact form", type: ComponentType.FORM };
  assert.equal((await knowledge.retrieve({ ...query, userId: alice.id }))[0].source, "YOUR_DESIGN");
  assert.ok((await knowledge.retrieve({ ...query, userId: bob.id })).every((r) => r.source === "LIBRARY"));
  await knowledge.removeTemplate(template.id);
  assert.ok((await knowledge.retrieve({ ...query, userId: alice.id })).every((r) => r.source === "LIBRARY"));
});

test("retrieval failures never break generation, and references reach the prompt", async () => {
  const prompts: string[] = [];
  const provider: AIProvider = { generateStructuredOutput: async (request) => { prompts.push(request.prompt); return new MockProvider().generateStructuredOutput(request); } };
  const retriever = { retrieve: async () => [{ title: "Ref A", description: "d", source: "LIBRARY" as const, score: 1, specification: formSpec("Reference") }] };
  const service = new GenerationService(provider, new ComponentTypeRouter(), new ResponseParser(), new SchemaValidator(), 1, retriever);
  const result = await service.generateWithUsage({ prompt: "a login form", componentType: ComponentType.FORM });
  assert.match(prompts[0], /Reference designs/);
  assert.match(prompts[0], /Ref A/);
  assert.deepEqual(result.references, [{ title: "Ref A", source: "LIBRARY" }]);

  const broken = new DesignKnowledgeService(new InMemoryDatabaseService(), { name: "x", dimensions: 768, embed: async () => { throw new Error("api down"); } });
  assert.deepEqual(await broken.retrieve({ prompt: "anything at all", type: ComponentType.FORM }), []);
});

test("refine pass adds tokens when it succeeds and falls back to the draft when it fails", async () => {
  let calls = 0;
  const ok: AIProvider = { generateStructuredOutput: async (r) => { calls++; return new MockProvider().generateStructuredOutput(r); } };
  const service = new GenerationService(ok, new ComponentTypeRouter(), new ResponseParser(), new SchemaValidator(), 1, undefined, true);
  const first = await service.generateWithUsage({ prompt: "a login form", componentType: ComponentType.FORM });
  assert.equal(calls, 2);
  assert.equal(first.usage.creditsUsed, 1);

  let n = 0;
  const flaky: AIProvider = { generateStructuredOutput: async (r) => { if (++n === 2) return { text: "not json", inputTokens: 5, outputTokens: 5 }; return new MockProvider().generateStructuredOutput(r); } };
  const second = await new GenerationService(flaky, new ComponentTypeRouter(), new ResponseParser(), new SchemaValidator(), 1, undefined, true)
    .generateWithUsage({ prompt: "a login form", componentType: ComponentType.FORM });
  assert.equal(second.specification.type, ComponentType.FORM);
});

test("page renderer shows new sections and escapes every new field", () => {
  const html = new PageRenderer().render({
    type: ComponentType.PAGE,
    theme: { primaryColor: "#112233", backgroundColor: "#ffffff", borderRadius: "8px", fontFamily: "Inter" },
    properties: {
      title: "Hi", stats: [{ value: "<b>9</b>", label: "x" }],
      pricing: [{ name: "<script>alert(1)</script>", price: "$1", features: ["<img src=x onerror=alert(1)>"], highlighted: true }],
      testimonials: [{ quote: "<i>q</i>", author: "A" }], faq: [{ question: "Q?", answer: "<u>a</u>" }],
      footerLinks: [{ label: "x", href: "javascript:alert(1)" }], imageUrl: "https://images.unsplash.com/photo-1?x=');}body{display:none}",
    },
  });
  for (const id of ['id="stats"', 'id="pricing"', 'id="testimonials"', 'id="faq"']) assert.ok(html.includes(id), id);
  assert.doesNotMatch(html, /<script>alert|<img src=x|<b>9|<i>q<|<u>a/);
  assert.doesNotMatch(html, /href="javascript:/);
  assert.doesNotMatch(html, /url\('[^']*'\);\}body/);
});

// ---------------------------------------------------------------- sessions, invitations, usage

test("server-side sessions can be verified, expire and be revoked", async () => {
  const db = new InMemoryDatabaseService();
  const user = await newUser(db, "s@x.com");
  const sessions = new SessionService(db, 60);
  const { token } = await sessions.create(user.id, "GOOGLE");
  assert.equal((await sessions.verify(token))?.userId, user.id);
  assert.equal(await sessions.verify(token + "x"), null);
  assert.equal(await sessions.verify(undefined), null);
  assert.equal(await sessions.verify(token, new Date(Date.now() + 61_000)), null, "expired");
  const second = await sessions.create(user.id, "GOOGLE");
  await sessions.revoke(second.token);
  assert.equal(await sessions.verify(second.token), null);
  const third = await sessions.create(user.id, "ADMIN");
  assert.equal(await sessions.revokeAll(user.id), 1);
  assert.equal(await sessions.verify(third.token), null);
});

test("invitations: emailed link, Google identity must match the invited email, single use", async () => {
  const db = new InMemoryDatabaseService();
  const admin = await newUser(db, "admin@x.com", UserRole.PLATFORM_ADMIN);
  const sent: string[] = [];
  const emails = { delivers: true, send: async (m: { text: string }) => { sent.push(m.text); } };
  let identity = { uid: "g1", email: "invitee@x.com", emailVerified: true, name: "Invitee Person" };
  const verifier: IdentityVerifier = { verifyIdToken: async () => identity };
  const service = new InvitationService(db, emails, verifier);

  await assert.rejects(service.create({ userId: (await newUser(db, "std@x.com")).id }, "a@b.co", "https://app.test"), /administrator/);
  const created = await service.create({ userId: admin.id }, " Invitee@X.com ", "https://app.test/");
  assert.equal(created.emailSent, true);
  assert.match(created.link, /^https:\/\/app\.test\/invite\/[0-9a-f]{64}$/);
  assert.ok(sent[0].includes(created.link));
  const token = created.link.split("/invite/")[1];
  assert.equal((await service.preview(token)).email, "invitee@x.com");

  identity = { ...identity, email: "attacker@x.com" };
  await assert.rejects(service.accept(token, "id-token"), /invitation is for invitee@x\.com/);
  identity = { ...identity, email: "invitee@x.com" };
  const user = await service.accept(token, "id-token");
  assert.equal(user.externalIdentityId, "g1");
  assert.equal(user.role, UserRole.STANDARD_USER);
  assert.equal(user.name, "Invitee Person");
  await assert.rejects(service.accept(token, "id-token"), /no longer pending/);
  assert.ok((await service.list({ userId: admin.id })).every((i) => i.tokenHash === ""));
  assert.equal((await db.listInvitations())[0].status, InvitationStatus.ACCEPTED);

  await assert.rejects(service.exportAndDelete({ userId: admin.id }), /cannot be deleted/);
  const exported = await service.exportAndDelete({ userId: user.id });
  assert.equal(exported.deleted, true);
  assert.equal(await db.findUser(user.id), null);
});

test("credit limits apply to standard users and never to the administrator", async () => {
  const db = new InMemoryDatabaseService();
  const user = await newUser(db, "u@x.com");
  const usage = new UsageService(db, 2);
  const session = { userId: user.id, role: UserRole.STANDARD_USER };
  await usage.assertCanGenerate(session);
  await usage.record(session, { inputTokens: 1, outputTokens: 1, creditsUsed: 1 });
  await usage.record(session, { inputTokens: 1, outputTokens: 1, creditsUsed: 1 });
  await assert.rejects(usage.assertCanGenerate(session), /credits/);
  assert.equal((await usage.summary(session)).creditsRemaining, 0);
  await usage.assertCanGenerate({ userId: user.id, role: UserRole.PLATFORM_ADMIN });
});

// ---------------------------------------------------------------- requirements hardening

test("requirements: CSV formulas are neutralised, patches are validated, reads have no side effects", async () => {
  const db = new InMemoryDatabaseService();
  const owner = await newUser(db, "r@x.com");
  const service = new RequirementsService(db, new AuthService(db, async () => null));
  const session = { userId: owner.id };
  await assert.rejects(service.createProject(session, 42, "text that is long enough to pass", true), /title/);
  const project = await service.createProject(session, "Demo", "=HYPERLINK(\"http://evil\") must be shown to every visitor of the site.", true);
  assert.equal((await service.getProjectDetail(session, project.id)).requirements.length, 0, "GET must not analyse");
  const items = await service.analyzeProject(session, project.id);
  assert.ok(items.length >= 1);
  const csv = await service.csv(session, project.id);
  assert.match(csv, /"'=HYPERLINK/);
  await assert.rejects(service.updateRequirement(session, project.id, items[0].id, { status: "BOGUS" }), /status/);
  await assert.rejects(service.updateRequirement(session, project.id, items[0].id, { storyPoints: 4 }), /storyPoints/);
  const updated = await service.updateRequirement(session, project.id, items[0].id, { storyPoints: 5, uncertainty: [], status: "APPROVED" });
  assert.equal(updated.storyPoints, 5);
  assert.equal((await service.analyzeProject(session, project.id)).length, items.length, "no destructive re-analysis by default");
});

// ---------------------------------------------------------------- websites and deployment

test("placement: natural language becomes safe selectors; unsafe selectors are rejected", async () => {
  const placement = new PlacementService();
  const below = placement.resolveByKeywords("Put it right below the header");
  assert.equal(below.position, "after");
  assert.equal(below.selectors[0], "header");
  assert.equal(placement.resolveByKeywords("above the footer").position, "before");
  assert.deepEqual(placement.resolveByKeywords("at the bottom of the page"), { selectors: ["body"], position: "append", source: "KEYWORDS" });
  assert.equal(placement.resolveByKeywords("after #pricing-table").selectors[0], "#pricing-table");
  assert.equal((await placement.resolve("under the hero section")).selectors[0], ".hero");
  assert.ok(isSafeSelector("main > section:first-of-type"));
  for (const bad of ["a{}", "<script>", "x; y", "a\\b", "url(x)", "", "a".repeat(200)]) assert.equal(isSafeSelector(bad), false, bad);
  assert.ok(pathMatches("*", "/x") && pathMatches("/blog/*", "/blog/a") && !pathMatches("/blog/*", "/shop") && pathMatches("/about", "/about/"));
  assert.match(outlineHtml('<header id="top" class="a b"></header><main><section id="pricing"></section></main><h1>Hello</h1>'), /header#top\.a\.b[\s\S]*section#pricing[\s\S]*h1: Hello/);
});

test("placement via AI is grounded, validated, and falls back on bad output", async () => {
  const good: AIProvider = { generateStructuredOutput: async () => ({ text: '{"selectors":["#hero-wrap","bad{}"],"position":"prepend"}', inputTokens: 1, outputTokens: 1 }) };
  const result = await new PlacementService(good).resolve("at the very top of the hero", "section#hero-wrap");
  assert.equal(result.source, "AI");
  assert.equal(result.selectors[0], "#hero-wrap");
  assert.ok(result.selectors.every(isSafeSelector));
  const bad: AIProvider = { generateStructuredOutput: async () => ({ text: "nonsense", inputTokens: 1, outputTokens: 1 }) };
  assert.equal((await new PlacementService(bad).resolve("below the header", "header")).source, "KEYWORDS");
});

test("domain normalisation accepts real domains and rejects IPs, local and malformed input", () => {
  assert.equal(normalizeDomain("https://WWW.Example.com:443/path?q=1"), "example.com");
  assert.equal(normalizeDomain("shop.example.co.uk"), "shop.example.co.uk");
  for (const bad of ["127.0.0.1", "localhost", "localhost:5173", "intranet.local", "http://10.0.0.5", "no spaces.com", "", "a", 42, "-bad-.com", "foo.internal"]) {
    assert.throws(() => normalizeDomain(bad), /./, String(bad));
  }
});

test("SSRF guard blocks private, loopback, link-local and mapped addresses", () => {
  for (const ip of ["127.0.0.1", "10.1.2.3", "172.16.5.5", "192.168.0.1", "169.254.169.254", "100.64.0.1", "::1", "fe80::1", "fd00::1", "::ffff:127.0.0.1", "0.0.0.0", "not-an-ip"]) {
    assert.equal(isBlockedAddress(ip), true, ip);
  }
  for (const ip of ["8.8.8.8", "93.184.216.34", "2606:4700:4700::1111"]) assert.equal(isBlockedAddress(ip), false, ip);
});

test("site ownership, verification, deployment and visitor-facing delivery", async () => {
  const db = new InMemoryDatabaseService();
  const owner = await newUser(db, "owner@x.com");
  const other = await newUser(db, "other@x.com");
  const preview = new PreviewService(new RendererRegistry());
  let txt: string[] = [];
  let page = "<html><head></head><body><header id='top'></header></body></html>";
  const sites = new SiteService(db, new PlacementService(), preview, { fetchText: async () => ({ status: 200, body: page }) }, { resolveTxt: async () => txt });
  const s = { userId: owner.id };

  const site = await sites.addSite(s, "https://www.MySite.com/about");
  assert.equal(site.domain, "mysite.com");
  await assert.rejects(sites.addSite({ userId: other.id }, "mysite.com"), /already linked/);
  await assert.rejects(sites.verify({ userId: other.id }, site.id), /do not own/);

  const template = await db.saveTemplate({ ownerId: owner.id, title: "Hero", componentType: ComponentType.FORM, visibility: "PRIVATE" as never, status: "DRAFT" as never, specification: formSpec("Join us"), createdAt: new Date() });
  await assert.rejects(sites.createDeployment(s, site.id, { templateId: template.id, description: "below the header" }), /Verify this website/);

  assert.equal((await sites.verify(s, site.id)).verified, false);
  txt = ["webcraft-verification=WRONG"];
  assert.equal((await sites.verify(s, site.id)).verified, false);
  page = `<meta content="${site.verificationToken}" name="webcraft-site-verification">`;
  const verified = await sites.verify(s, site.id);
  assert.deepEqual([verified.verified, verified.method], [true, "META"]);

  await assert.rejects(sites.createDeployment({ userId: other.id }, site.id, { templateId: template.id, description: "x header" }), /do not own/);
  const deployment = await sites.createDeployment(s, site.id, { templateId: template.id, description: "just below the header", pathPattern: "/blog/*" });
  assert.deepEqual([deployment.placement.selectors[0], deployment.placement.position], ["header", "after"]);
  await assert.rejects(sites.createDeployment(s, site.id, { templateId: template.id, selectors: ["a{}"], position: "after" }), /selectors/);

  // visitors: only the verified origin, only matching paths
  await assert.rejects(sites.publicConfig(site.siteKey, "https://evil.com", "/blog/a"), /not valid for this origin/);
  await assert.rejects(sites.publicConfig(site.siteKey, null, "/blog/a"), /not valid/);
  await assert.rejects(sites.publicConfig("wc_unknownkey123", "https://mysite.com", "/"), /Unknown site/);
  assert.equal((await sites.publicConfig(site.siteKey, "https://mysite.com", "/blog/a")).deployments.length, 1);
  assert.equal((await sites.publicConfig(site.siteKey, "https://www.mysite.com", "/shop")).deployments.length, 0);

  const embed = await sites.embedForDeployment(deployment.id);
  assert.deepEqual(embed.frameAncestors, ["https://mysite.com", "https://www.mysite.com"]);
  assert.match(embed.html, /webcraft:height/);
  assert.match(embed.html, /<\/script><\/body>/);

  await sites.updateDeployment(s, deployment.id, { enabled: false });
  assert.equal((await sites.publicConfig(site.siteKey, "https://mysite.com", "/blog/a")).deployments.length, 0);
  await assert.rejects(sites.embedForDeployment(deployment.id), /not found/i);
  await sites.updateDeployment(s, deployment.id, { enabled: true, selectors: ["#x"], position: "before" });
  await sites.deleteDeployment(s, deployment.id);
  await sites.removeSite(s, site.id);
  assert.equal((await sites.listSites(s)).length, 0);
});

// ---------------------------------------------------------------- Google sign-up and user management

function firebaseWith(db: InMemoryDatabaseService, allowSignup: boolean) {
  let identity = { uid: "uid-1", email: "new.person@gmail.com", emailVerified: true, name: "New Person" };
  const service = new FirebaseAuthService(db, "p", undefined, undefined, async () => identity, allowSignup);
  return { service, as: (next: Partial<typeof identity>) => { identity = { ...identity, ...next }; } };
}

test("Google sign-in creates a new standard user the first time", async () => {
  const db = new InMemoryDatabaseService();
  const { service } = firebaseWith(db, true);
  const first = await service.signIn("token");
  assert.equal(first.created, true);
  assert.equal(first.user.email, "new.person@gmail.com");
  assert.equal(first.user.name, "New Person");
  assert.equal(first.user.role, UserRole.STANDARD_USER);
  const again = await service.signIn("token");
  assert.equal(again.created, false);
  assert.equal(again.user.id, first.user.id);
  assert.equal(await db.countUsers(), 1);
});

test("Google sign-in respects closed sign-up, the admin account, suspension and identity changes", async () => {
  const db = new InMemoryDatabaseService();
  const closed = firebaseWith(db, false);
  await assert.rejects(() => closed.service.signIn("t"), /sign-ups are closed/i);

  const admin = await newUser(db, "boss@example.com", UserRole.PLATFORM_ADMIN);
  const open = firebaseWith(db, true);
  open.as({ email: "boss@example.com", uid: "uid-boss" });
  await assert.rejects(() => open.service.signIn("t"), /administrator signs in with email and password/i);
  assert.equal((await db.findUser(admin.id))?.externalIdentityId, undefined, "must not link a Google identity to the admin");

  open.as({ email: "member@example.com", uid: "uid-member" });
  const { user } = await open.service.signIn("t");
  await db.saveUser({ ...user, disabledAt: new Date() });
  await assert.rejects(() => open.service.signIn("t"), /suspended/i);
  await db.saveUser({ ...user, disabledAt: undefined });
  open.as({ uid: "uid-someone-else" });
  await assert.rejects(() => open.service.signIn("t"), /different Google identity/i);
});

test("administrator can list, suspend (ending sessions), reactivate and delete users", async () => {
  const db = new InMemoryDatabaseService();
  const admin = await newUser(db, "root@example.com", UserRole.PLATFORM_ADMIN);
  const member = await newUser(db, "member@example.com");
  const sessions = new SessionService(db);
  const auth = new AuthService(db, (token) => sessions.verify(token));
  const users = new UserAdminService(db);
  const adminSession = { userId: admin.id, role: UserRole.PLATFORM_ADMIN };
  const memberSession = { userId: member.id, role: UserRole.STANDARD_USER };

  const list = await users.list(adminSession);
  assert.equal(list.length, 2);
  assert.equal(list.find((row) => row.email === "member@example.com")?.status, "ACTIVE");
  await assert.rejects(() => users.list(memberSession), /administrator/i);

  const { token } = await sessions.create(member.id, "GOOGLE");
  assert.equal((await auth.verifySession(token)).userId, member.id);
  await users.setDisabled(adminSession, member.id, true);
  await assert.rejects(() => auth.verifySession(token), /./, "suspension must end the user's sessions");
  assert.equal((await users.list(adminSession)).find((row) => row.id === member.id)?.status, "SUSPENDED");
  await users.setDisabled(adminSession, member.id, false);
  assert.equal((await users.list(adminSession)).find((row) => row.id === member.id)?.status, "ACTIVE");

  await assert.rejects(() => users.setDisabled(adminSession, admin.id, true), /cannot be changed/i);
  await assert.rejects(() => users.remove(adminSession, admin.id), /cannot be changed/i);
  await assert.rejects(() => users.remove(memberSession, member.id), /administrator/i);
  await users.remove(adminSession, member.id);
  assert.equal(await db.findUser(member.id), null);
});

// ---------------------------------------------------------------- model-output safeguards

test("model answers that are valid JSON but broken are rejected so the request is retried", () => {
  const parser = new ResponseParser();
  const page = (properties: Record<string, unknown>) => parser.normalizeOutput({ properties, theme: {} }, ComponentType.PAGE);
  assert.doesNotThrow(() => parser.assertComplete(page({ title: "Hi", faq: [{ question: "a", answer: "b" }, { question: "c", answer: "d" }] })));
  assert.throws(() => parser.assertComplete(page({ faq: [{ question: "a", answer: "b" }] })), /headline/i);
  assert.throws(() => parser.assertComplete(page({ title: "Hi", faq: [{ answer: "b" }, { question: "a" }, { answer: "d" }, { question: "c" }] })), /fragments/i);
  // Genuinely one-field items (all the same key) are fine.
  assert.doesNotThrow(() => parser.assertComplete(page({ title: "Hi", tags: [{ label: "a" }, { label: "b" }] })));
});

test("theme colours the model gets slightly wrong are repaired instead of failing the request", () => {
  const parser = new ResponseParser();
  const theme = (value: Record<string, string>) => parser.normalizeOutput({ properties: {}, theme: value }, ComponentType.FORM).theme;
  assert.equal(theme({ primaryColor: "#FFF", backgroundColor: "rgb(15, 23, 42)" }).primaryColor, "#ffffff");
  assert.equal(theme({ primaryColor: "#FFF", backgroundColor: "rgb(15, 23, 42)" }).backgroundColor, "#0f172a");
  assert.equal(theme({ primaryColor: "navy", backgroundColor: "not-a-colour" }).primaryColor, "#1e3a8a");
  assert.equal(theme({ primaryColor: "2D5A27" }).primaryColor, "#2d5a27");
  assert.equal(theme({ primaryColor: "hsl(120, 50%, 50%)" }).primaryColor, "#40bf40");
  assert.equal(theme({ primaryColor: "navy", backgroundColor: "not-a-colour" }).backgroundColor, "#ffffff");
  assert.equal(theme({ fontFamily: "'Playfair Display', serif", borderRadius: "12px 4px" }).fontFamily, "Playfair Display, serif");
  assert.equal(theme({ borderRadius: "12px 4px" }).borderRadius, "12px");
  assert.doesNotThrow(() => new SchemaValidator().validateSpecification(parser.normalizeOutput({ properties: {}, theme: { primaryColor: "rgb(1,2,3)", backgroundColor: "white" } }, ComponentType.FORM)));
});

test("reference designs are condensed into valid, short JSON instead of being cut off mid-structure", () => {
  const big = { title: "x".repeat(300), items: Array.from({ length: 9 }, (_, i) => ({ name: `n${i}`, image: "https://images.example.com/a.jpg?w=1200" })) };
  const condensed = PromptBuilder.condense(big) as { title: string; items: Array<{ image: string }> };
  assert.equal(condensed.items.length, 2);
  assert.ok(condensed.title.length <= 70);
  assert.equal(condensed.items[0].image, "https://example.com/image.jpg");
  const prompt = new PromptBuilder().forRequest("a form").forComponent(ComponentType.FORM).withExamples([{ title: "T", description: "D", specification: big }]).buildPrompt();
  const json = prompt.split("\n").find((line) => line.startsWith("{\"title\""))!;
  assert.doesNotThrow(() => JSON.parse(json), "the reference must remain parseable JSON");
});

// ---------------------------------------------------------------- sites running on the developer's computer

test("local development sites are linked without verification and only framed by their own origin", async () => {
  const db = new InMemoryDatabaseService();
  const owner = await newUser(db, "dev@example.com");
  const other = await newUser(db, "dev2@example.com");
  const session = { userId: owner.id, role: UserRole.STANDARD_USER };
  const otherSession = { userId: other.id, role: UserRole.STANDARD_USER };
  const preview = new PreviewService(new RendererRegistry());
  const fetcher = { fetchText: async () => { throw new Error("the server must not fetch local sites"); } };
  const sites = new SiteService(db, new PlacementService(), preview, fetcher, { resolveTxt: async () => [] }, true);
  const closed = new SiteService(db, new PlacementService(), preview, fetcher, { resolveTxt: async () => [] }, false);

  assert.equal(normalizeDomain("http://LOCALHOST:5173/page", true), "localhost:5173");
  assert.equal(normalizeDomain("127.0.0.1:8080", true), "127.0.0.1:8080");
  assert.equal(normalizeDomain("shop.localhost:3000", true), "shop.localhost:3000");
  assert.throws(() => normalizeDomain("10.0.0.5:80", true), /./, "only loopback addresses count as local");
  await assert.rejects(() => closed.addSite(session, "localhost:5173"), /./, "disabled by configuration");

  const site = await sites.addSite(session, "localhost:5173");
  assert.equal(site.domain, "localhost:5173");
  assert.ok(site.verifiedAt);
  assert.equal(site.verifiedVia, "LOCAL");
  await assert.rejects(() => sites.addSite(session, "localhost:5173"), /already linked/i);
  const theirs = await sites.addSite(otherSession, "localhost:5173"); // another account may link its own copy
  assert.notEqual(theirs.siteKey, site.siteKey);

  const template = await db.saveTemplate({ ownerId: owner.id, title: "Hero", componentType: ComponentType.FORM, visibility: "PRIVATE" as never, status: "DRAFT" as never, specification: formSpec("Hello"), createdAt: new Date() });
  const deployment = await sites.createDeployment(session, site.id, { templateId: template.id, description: "right below the header" });
  assert.ok(deployment.placement.selectors.length > 0);

  const config = await sites.publicConfig(site.siteKey, "http://localhost:5173", "/");
  assert.equal(config.deployments.length, 1);
  await assert.rejects(() => sites.publicConfig(site.siteKey, "http://localhost:9999", "/"), /not valid for this origin/i);
  await assert.rejects(() => sites.publicConfig(site.siteKey, "https://evil.com", "/"), /not valid for this origin/i);
  assert.deepEqual((await sites.embedForDeployment(deployment.id)).frameAncestors, ["http://localhost:5173", "https://localhost:5173"]);
  await assert.rejects(() => sites.checkInstall(session, site.id), /own computer/i);
});
