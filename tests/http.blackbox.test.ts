import assert from "node:assert/strict";
import { spawn, ChildProcessWithoutNullStreams } from "node:child_process";
import { createServer } from "node:net";
import { after, test } from "node:test";

const startServer = async (): Promise<{ child: ChildProcessWithoutNullStreams; baseUrl: string }> => {
  const portServer = createServer();
  await new Promise<void>((resolve, reject) => {
    portServer.once("error", reject);
    portServer.listen(0, "127.0.0.1", resolve);
  });
  const address = portServer.address();
  assert.ok(address && typeof address !== "string");
  const port = address.port;
  await new Promise<void>((resolve, reject) => portServer.close((error) => error ? reject(error) : resolve()));

  const child = spawn(process.execPath, ["--import", "tsx", "src/server.ts"], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      PORT: String(port),
      HOST: "127.0.0.1",
      ADMIN_EMAIL: "admin@example.test",
      ADMIN_PASSWORD: "test-password",
      ADMIN_SESSION_SECRET: "test-session-secret-with-at-least-32-characters",
      GEMINI_API_KEY: "",
      DATABASE_URL: "",
      GENERATE_LIMIT_PER_MIN: "30",
    },
    stdio: ["pipe", "pipe", "pipe"],
  });
  child.stdin.end();

  let output = "";
  child.stdout.on("data", (chunk: Buffer) => { output += chunk.toString(); });
  child.stderr.on("data", (chunk: Buffer) => { output += chunk.toString(); });

  const baseUrl = `http://127.0.0.1:${port}`;
  for (let attempt = 0; attempt < 100; attempt++) {
    if (child.exitCode !== null) throw new Error(`Server exited before becoming ready:\n${output}`);
    try {
      const response = await fetch(`${baseUrl}/api/health`);
      if (response.ok) return { child, baseUrl };
    } catch {
      // The child has not started listening yet.
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  child.kill("SIGTERM");
  throw new Error(`Server did not become ready:\n${output}`);
};

test("HTTP black-box: auth, generation, template lifecycle, public catalog, and embed", async (t) => {
  const { child, baseUrl } = await startServer();
  t.after(async () => {
    if (child.exitCode === null) {
      child.kill("SIGTERM");
      await new Promise<void>((resolve) => child.once("exit", () => resolve()));
    }
  });

  const call = (path: string, init?: RequestInit) => fetch(`${baseUrl}${path}`, init);
  const json = (body: unknown): RequestInit => ({
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

  const health = await call("/api/health");
  assert.equal(health.status, 200);
  assert.deepEqual(await health.json(), { status: "ok", ai: "mock", database: "in-memory" });

  const unauthorized = await call("/api/generate", json({ prompt: "Create a login form" }));
  assert.equal(unauthorized.status, 401);
  assert.equal((await unauthorized.json()).code, "UNAUTHORIZED");

  const invalidLogin = await call("/api/admin/login", json({ email: "admin@example.test", password: "wrong" }));
  assert.equal(invalidLogin.status, 401);

  const login = await call("/api/admin/login", json({ email: "ADMIN@example.test", password: "test-password" }));
  assert.equal(login.status, 200);
  assert.match(login.headers.get("set-cookie") ?? "", /HttpOnly/);
  const cookie = (login.headers.get("set-cookie") ?? "").split(";")[0];
  assert.ok(cookie.startsWith("wc_session="));
  assert.equal((await login.json()).authenticated, true);

  const session = await call("/api/admin/session", { headers: { Cookie: cookie } });
  assert.equal(session.status, 200);
  assert.equal((await session.json()).email, "admin@example.test");

  const invalidPrompt = await call("/api/generate", {
    ...json({ prompt: "tiny" }),
    headers: { "Content-Type": "application/json", Cookie: cookie },
  });
  assert.equal(invalidPrompt.status, 400);
  assert.equal((await invalidPrompt.json()).code, "VALIDATION");

  const generated = await call("/api/generate", {
    ...json({ prompt: "Create a dedicated login form with email and password" }),
    headers: { "Content-Type": "application/json", Cookie: cookie },
  });
  assert.equal(generated.status, 200);
  const result = await generated.json() as {
    spec: { type: string };
    preview: { html: string };
    usage: { inputTokens: number; outputTokens: number; creditsUsed: number };
  };
  assert.equal(result.spec.type, "FORM");
  assert.equal(result.usage.creditsUsed, 1);
  assert.match(result.preview.html, /<form/i);

  const emptyTemplates = await call("/api/templates", { headers: { Cookie: cookie } });
  assert.equal(emptyTemplates.status, 200);
  assert.deepEqual(await emptyTemplates.json(), []);

  const invalidTemplate = await call("/api/templates", {
    ...json({ title: "Bad", specification: { type: "FORM", properties: {}, theme: { primaryColor: "red" } } }),
    headers: { "Content-Type": "application/json", Cookie: cookie },
  });
  assert.equal(invalidTemplate.status, 400);

  const created = await call("/api/templates", {
    ...json({ title: "  Signup form  ", specification: result.spec }),
    headers: { "Content-Type": "application/json", Cookie: cookie },
  });
  assert.equal(created.status, 201);
  const template = await created.json() as { id: string; title: string; status: string; visibility: string };
  assert.equal(template.title, "Signup form");
  assert.equal(template.status, "DRAFT");
  assert.equal(template.visibility, "PRIVATE");

  const preview = await call(`/api/templates/${template.id}/preview`, { headers: { Cookie: cookie } });
  assert.equal(preview.status, 200);
  assert.match((await preview.json()).html, /<form/i);

  const published = await call(`/api/templates/${template.id}/publish`, {
    method: "POST",
    headers: { Cookie: cookie },
  });
  assert.equal(published.status, 200);
  const publishedTemplate = await published.json() as { status: string; visibility: string };
  assert.equal(publishedTemplate.status, "PUBLISHED");
  assert.equal(publishedTemplate.visibility, "PUBLIC");

  const publicForms = await call("/api/public/forms");
  assert.equal(publicForms.status, 200);
  assert.ok(((await publicForms.json()) as Array<{ id: string }>).some((item) => item.id === template.id));

  const embedded = await call(`/api/embed/${template.id}`);
  assert.equal(embedded.status, 200);
  assert.match((await embedded.json()).html, /<form/i);
  const embedPage = await call(`/embed/${template.id}`);
  assert.equal(embedPage.status, 200);
  assert.match(embedPage.headers.get("content-type") ?? "", /text\/html/);

  const usage = await call("/api/usage", { headers: { Cookie: cookie } });
  assert.equal(usage.status, 200);
  assert.deepEqual(await usage.json(), {
    inputTokens: result.usage.inputTokens,
    outputTokens: result.usage.outputTokens,
    generations: 1,
    creditsUsed: 1,
    creditLimit: null,
    creditsRemaining: null,
  });

  const updated = await call(`/api/templates/${template.id}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify({ title: "Renamed signup form" }),
  });
  assert.equal(updated.status, 200);
  assert.equal((await updated.json()).title, "Renamed signup form");

  const unpublished = await call(`/api/templates/${template.id}/unpublish`, {
    method: "POST",
    headers: { Cookie: cookie },
  });
  assert.equal(unpublished.status, 200);
  assert.equal((await unpublished.json()).status, "DRAFT");
  assert.equal((await call(`/api/embed/${template.id}`)).status, 403);
  assert.equal((await call("/api/public/templates")).status, 200);

  const deleted = await call(`/api/templates/${template.id}`, { method: "DELETE", headers: { Cookie: cookie } });
  assert.equal(deleted.status, 204);
  const missing = await call(`/api/templates/${template.id}`, { headers: { Cookie: cookie } });
  assert.equal(missing.status, 404);

  const logout = await call("/api/admin/logout", { method: "POST" });
  assert.equal(logout.status, 204);
  assert.match(logout.headers.get("set-cookie") ?? "", /Max-Age=0/);
  assert.equal((await call("/api/usage")).status, 401);
  assert.equal((await call("/api/not-a-route")).status, 404);
});
