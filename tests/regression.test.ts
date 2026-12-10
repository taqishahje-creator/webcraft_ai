import assert from "node:assert/strict";
import test from "node:test";
import { ResponseParser } from "../src/ai/ResponseParser";
import { AuthService } from "../src/services/AuthService";
import { EmbedService } from "../src/services/EmbedService";
import { PreviewService } from "../src/services/PreviewService";
import { TemplateService } from "../src/services/TemplateService";
import { ComponentType, TemplateStatus, Visibility } from "../src/domain/enums";
import { ForbiddenError, NotFoundError, ParseError, UnauthorizedError } from "../src/domain/errors";
import { InMemoryDatabaseService } from "../src/persistence/InMemoryDatabaseService";
import { RendererRegistry } from "../src/rendering/RendererRegistry";
import { SchemaValidator } from "../src/validation/SchemaValidator";

const specification = {
  type: ComponentType.FORM,
  properties: { fields: [] },
  theme: {
    primaryColor: "#2563eb",
    backgroundColor: "#ffffff",
    borderRadius: "8px",
    fontFamily: "Inter, sans-serif",
  },
};

test("Regression: prompt limits include the minimum and reject overlong input", () => {
  const validator = new SchemaValidator();
  assert.doesNotThrow(() => validator.validateRequest("12345"));
  assert.throws(() => validator.validateRequest("1234"));
  assert.doesNotThrow(() => validator.validateRequest("x".repeat(2000)));
  assert.throws(() => validator.validateRequest("x".repeat(2001)));
});

test("Regression: parser accepts fenced JSON but rejects valid non-object JSON", () => {
  const parser = new ResponseParser();
  assert.deepEqual(parser.parseResponse('```json\n{"properties":{}}\n```'), { properties: {} });
  assert.throws(() => parser.normalizeOutput(null, ComponentType.FORM), ParseError);
  assert.throws(() => parser.parseResponse("not json"), ParseError);
});

test("Regression: template edits version specification changes, enforce ownership, and preserve title-only history", async () => {
  const db = new InMemoryDatabaseService();
  const alice = await db.saveUser({ name: "Alice", email: "alice@example.test", createdAt: new Date() });
  const bob = await db.saveUser({ name: "Bob", email: "bob@example.test", createdAt: new Date() });
  const auth = new AuthService(db, async (token) => token ? { userId: token } : null);
  const service = new TemplateService(db, new SchemaValidator(), auth, new PreviewService(new RendererRegistry()));
  const template = await service.createTemplate({ userId: alice.id }, { title: "Form", specification });

  const renamed = await service.updateTemplate({ userId: alice.id }, template.id, { title: "  New title  " });
  assert.equal(renamed.title, "New title");
  assert.equal(await db.countVersions(template.id), 1);

  const changedSpec = { ...specification, properties: { fields: [{ label: "Email" }] } };
  await service.updateTemplate({ userId: alice.id }, template.id, { specification: changedSpec });
  assert.equal(await db.countVersions(template.id), 2);
  await assert.rejects(service.updateTemplate({ userId: bob.id }, template.id, { title: "Intrusion" }), ForbiddenError);
  await assert.rejects(service.deleteTemplate({ userId: bob.id }, template.id), ForbiddenError);
  await assert.rejects(service.getTemplate({ userId: bob.id }, "missing"), NotFoundError);
});

test("Regression: invalid sessions and unpublished templates cannot access protected operations or embeds", async () => {
  const db = new InMemoryDatabaseService();
  const alice = await db.saveUser({ name: "Alice", email: "alice@example.test", createdAt: new Date() });
  const auth = new AuthService(db, async (token) => token ? { userId: token } : null);
  await assert.rejects(auth.verifySession(undefined), UnauthorizedError);
  await assert.rejects(auth.verifySession("deleted-user"), UnauthorizedError);

  const service = new TemplateService(db, new SchemaValidator(), auth, new PreviewService(new RendererRegistry()));
  const template = await service.createTemplate({ userId: alice.id }, { title: "Private", specification });
  const embeds = new EmbedService(db, new PreviewService(new RendererRegistry()), ["https://allowed.example"]);
  await assert.rejects(embeds.buildEmbedResponse(template.id, "https://allowed.example"), ForbiddenError);
  await assert.rejects(embeds.buildEmbedResponse(template.id, "https://untrusted.example"), ForbiddenError);

  await service.publishTemplate({ userId: alice.id }, template.id);
  assert.equal((await embeds.buildEmbedResponse(template.id, "https://allowed.example")).id, template.id);
  await assert.rejects(embeds.buildEmbedResponse(template.id, null), ForbiddenError);
  await service.unpublishTemplate({ userId: alice.id }, template.id);
  await assert.rejects(embeds.getPublicTemplate(template.id), ForbiddenError);
  assert.equal((await db.findTemplate(template.id))?.status, TemplateStatus.DRAFT);
  assert.equal((await db.findTemplate(template.id))?.visibility, Visibility.PRIVATE);
});
