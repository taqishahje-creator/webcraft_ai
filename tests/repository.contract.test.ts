/**
 * One behavioural contract, run against BOTH repository implementations.
 * The PostgreSQL run needs a database and is skipped unless TEST_DATABASE_URL is set:
 *   TEST_DATABASE_URL=postgres://webcraft:pw@127.0.0.1:55432/webcraft npm test
 * (It wipes the public schema first, so use a throw-away database.)
 */
import assert from "node:assert/strict";
import test from "node:test";
import { Pool } from "pg";
import { DatabaseService } from "../src/persistence/DatabaseService";
import { InMemoryDatabaseService } from "../src/persistence/InMemoryDatabaseService";
import { PostgresDatabaseService } from "../src/persistence/PostgresDatabaseService";
import { LocalEmbeddingProvider } from "../src/ai/LocalEmbeddingProvider";
import { ComponentType, InvitationStatus, TemplateStatus, UserRole, Visibility } from "../src/domain/enums";
import { ComponentSpec } from "../src/domain/models";

const spec: ComponentSpec = {
  type: ComponentType.FORM,
  properties: { title: "Login" },
  theme: { primaryColor: "#112233", backgroundColor: "#ffffff", borderRadius: "8px", fontFamily: "Inter" },
};

async function exercise(db: DatabaseService) {
  const embedder = new LocalEmbeddingProvider();

  // ---- users
  const alice = await db.saveUser({ name: "Alice", email: "Alice@Example.com", role: UserRole.STANDARD_USER, dataRetention: "USER_CONTROLLED", createdAt: new Date() });
  const bob = await db.saveUser({ name: "Bob", email: "bob@example.com", role: UserRole.PLATFORM_ADMIN, dataRetention: "USER_CONTROLLED", createdAt: new Date() });
  assert.equal((await db.findUserByEmail("ALICE@example.com"))?.id, alice.id);
  assert.equal(await db.findUser("not-a-valid-id"), null);
  assert.equal(await db.countUsers(), 2);
  assert.equal((await db.saveUser({ ...alice, externalIdentityId: "uid-1" })).externalIdentityId, "uid-1");
  await assert.rejects(db.saveUser({ name: "Dup", email: "bob@example.com", dataRetention: "USER_CONTROLLED", createdAt: new Date() }), /already exists/);

  // ---- suspension flag and the administrator's user summaries
  assert.ok((await db.saveUser({ ...alice, externalIdentityId: "uid-1", disabledAt: new Date() })).disabledAt);
  assert.ok((await db.findUser(alice.id))?.disabledAt);
  assert.equal((await db.saveUser({ ...alice, externalIdentityId: "uid-1", disabledAt: undefined })).disabledAt, undefined);
  const summaries = await db.listUserSummaries();
  assert.equal(summaries.length, 2);
  assert.deepEqual(summaries.find((row) => row.user.id === alice.id) && { d: summaries.find((row) => row.user.id === alice.id)!.designs, p: summaries.find((row) => row.user.id === alice.id)!.published }, { d: 0, p: 0 });

  // ---- login sessions
  const created = await db.saveAuthSession({ userId: alice.id, tokenHash: "h1", kind: "GOOGLE", createdAt: new Date(), expiresAt: new Date(Date.now() + 60_000), lastSeenAt: new Date() });
  assert.equal((await db.findAuthSessionByTokenHash("h1"))?.id, created.id);
  await db.saveAuthSession({ userId: alice.id, tokenHash: "h2", kind: "GOOGLE", createdAt: new Date(), expiresAt: new Date(Date.now() - 1000), lastSeenAt: new Date() });
  assert.equal(await db.deleteExpiredAuthSessions(new Date()), 1);
  assert.equal(await db.deleteAuthSessionsForUser(alice.id), 1);
  assert.equal(await db.findAuthSessionByTokenHash("h1"), null);

  // ---- shared rate limit window
  assert.equal((await db.incrementRateLimit("k", 60_000)).count, 1);
  assert.equal((await db.incrementRateLimit("k", 60_000)).count, 2);
  assert.equal((await db.incrementRateLimit("other", 60_000)).count, 1);

  // ---- invitations: a PENDING invitation can be consumed exactly once
  const invite = await db.saveInvitation({ email: "New@Example.com", tokenHash: "t1", status: InvitationStatus.PENDING, expiresAt: new Date(Date.now() + 1000), createdBy: bob.id, createdAt: new Date() });
  assert.equal((await db.findInvitationByTokenHash("t1"))?.email, "new@example.com");
  assert.equal(await db.consumeInvitation(invite.id, alice.id), true);
  assert.equal(await db.consumeInvitation(invite.id, alice.id), false);

  // ---- templates, versions, public listing
  const template = await db.saveTemplate({ ownerId: alice.id, title: "T", componentType: ComponentType.FORM, visibility: Visibility.PRIVATE, status: TemplateStatus.DRAFT, specification: spec, createdAt: new Date() });
  await db.saveTemplateVersion({ templateId: template.id, version: 1, specification: spec, createdAt: new Date() });
  assert.equal(await db.countVersions(template.id), 1);
  assert.deepEqual((await db.queryPublicTemplates()).length, 0);
  await db.saveTemplate({ ...template, visibility: Visibility.PUBLIC, status: TemplateStatus.PUBLISHED });
  assert.equal((await db.queryPublicTemplates()).length, 1);
  const aliceRow = (await db.listUserSummaries()).find((row) => row.user.id === alice.id)!;
  assert.equal(aliceRow.designs, 1);
  assert.equal(aliceRow.published, 1);
  assert.equal((await db.findTemplate(template.id))?.specification.properties.title, "Login");
  assert.equal((await db.listTemplatesByOwner(alice.id)).length, 1);

  // ---- history
  const generation = await db.saveGeneration({ userId: alice.id, prompt: "login form", componentType: ComponentType.FORM, specification: spec, inputTokens: 10, outputTokens: 5, creditsUsed: 1, createdAt: new Date() });
  assert.equal((await db.listGenerations(alice.id, 10, 0)).length, 1);
  assert.equal(await db.attachGenerationToTemplate(generation.id, bob.id, template.id), false); // not the owner
  assert.equal(await db.attachGenerationToTemplate(generation.id, alice.id, template.id), true);
  assert.equal((await db.findGeneration(generation.id))?.templateId, template.id);
  assert.equal(await db.deleteGeneration(generation.id, bob.id), false);

  // ---- usage
  await db.recordUsage(alice.id, 100, 50, 1);
  await db.recordUsage(alice.id, 20, 10, 1);
  assert.deepEqual(await db.getUsageSummary(alice.id), { inputTokens: 120, outputTokens: 60, generations: 2, creditsUsed: 2 });

  // ---- sites and deployments
  const site = await db.saveSite({ ownerId: alice.id, domain: "example.com", siteKey: "wc_abc", verificationToken: "tok", createdAt: new Date() });
  await assert.rejects(db.saveSite({ ownerId: bob.id, domain: "example.com", siteKey: "wc_def", verificationToken: "t", createdAt: new Date() }), /already linked/);
  // local development addresses cannot be owned: one per account, but any account may link its own
  await db.saveSite({ ownerId: alice.id, domain: "localhost:5173", siteKey: "wc_l1", verificationToken: "t", createdAt: new Date() });
  await db.saveSite({ ownerId: bob.id, domain: "localhost:5173", siteKey: "wc_l2", verificationToken: "t", createdAt: new Date() });
  await assert.rejects(db.saveSite({ ownerId: alice.id, domain: "localhost:5173", siteKey: "wc_l3", verificationToken: "t", createdAt: new Date() }), /already linked/);
  assert.equal((await db.findSiteByKey("wc_abc"))?.id, site.id);
  assert.equal((await db.findSiteByDomain("example.com"))?.id, site.id);
  const verified = await db.saveSite({ ...site, verifiedAt: new Date(), verifiedVia: "DNS" });
  assert.equal(verified.verifiedVia, "DNS");
  const deployment = await db.saveDeployment({ siteId: site.id, templateId: template.id, name: "Hero", placement: { description: "below header", selectors: ["header"], position: "after", pathPattern: "*" }, enabled: true, createdAt: new Date(), updatedAt: new Date() });
  assert.deepEqual((await db.findDeployment(deployment.id))?.placement.selectors, ["header"]);
  assert.equal((await db.listDeployments(site.id)).length, 1);

  // ---- embeddings: nearest first, per-user visibility, model separation
  const texts = ["login form for returning users with email and password", "restaurant landing page with menu and gallery", "pricing card with three plans"];
  const vectors = await embedder.embed(texts, "DOCUMENT");
  for (const [i, text] of texts.entries()) {
    await db.upsertEmbedding({ kind: "EXAMPLE", refId: `ex${i}`, ownerId: null, content: text, contentHash: `h${i}`, model: embedder.name, payload: { i }, vector: vectors[i] });
  }
  await db.upsertEmbedding({ kind: "TEMPLATE", refId: template.id, ownerId: bob.id, content: "bob private login", contentHash: "x", model: embedder.name, payload: {}, vector: vectors[0] });
  const [query] = await embedder.embed(["sign in form with email password"], "QUERY");
  const forAlice = await db.searchEmbeddings(query, { kinds: ["EXAMPLE", "TEMPLATE"], model: embedder.name, userId: alice.id, limit: 3 });
  assert.equal(forAlice[0].refId, "ex0");
  assert.ok(forAlice.every((match) => match.kind === "EXAMPLE"), "another user's TEMPLATE rows must never be returned");
  assert.equal((await db.searchEmbeddings(query, { kinds: ["EXAMPLE"], model: "other-model", limit: 3 })).length, 0);
  assert.equal((await db.listEmbeddingHashes("EXAMPLE")).get("ex1"), "h1");
  await db.upsertEmbedding({ kind: "EXAMPLE", refId: "ex1", ownerId: null, content: "changed", contentHash: "h1b", model: embedder.name, payload: {}, vector: vectors[1] });
  assert.equal((await db.listEmbeddingHashes("EXAMPLE")).get("ex1"), "h1b");

  // ---- deleting a user removes everything they own
  await db.deleteUserData(alice.id);
  assert.equal(await db.findUser(alice.id), null);
  assert.equal(await db.findTemplate(template.id), null);
  assert.equal(await db.findSite(site.id), null);
  assert.equal(await db.findDeployment(deployment.id), null);
  assert.equal((await db.listGenerations(alice.id, 10, 0)).length, 0);
}

test("repository contract: in-memory implementation", async () => {
  const db = new InMemoryDatabaseService();
  await db.connect();
  await exercise(db);
});

const url = process.env.TEST_DATABASE_URL;
test("repository contract: PostgreSQL + pgvector implementation", { skip: url ? false : "set TEST_DATABASE_URL to run" }, async () => {
  const pool = new Pool({ connectionString: url });
  await pool.query("DROP SCHEMA public CASCADE; CREATE SCHEMA public;");
  await pool.end();
  const db = new PostgresDatabaseService(url!, { maxConnections: 2 });
  try {
    await db.connect();
    await db.connect(); // migrations are idempotent
    await exercise(db);
  } finally {
    await db.close();
  }
});
