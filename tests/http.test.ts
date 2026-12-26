import assert from "node:assert/strict";
import { spawn, ChildProcess } from "node:child_process";
import { createServer } from "node:net";
import test from "node:test";

/** Drop a volatile field (e.g. a timestamp) before comparing a JSON payload. */
const without = (value: Record<string, unknown>, key: string) => { const { [key]: _ignored, ...rest } = value; return rest; };

const ADMIN_EMAIL = "testing@example.com";
const ADMIN_PASSWORD = "test-password";
const ADMIN_SESSION_SECRET = "test-session-secret-with-more-than-32-characters";

async function unusedPort(): Promise<number> {
  const server = createServer();
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  return address.port;
}

async function startServer(port: number): Promise<{ child: ChildProcess; output: () => string; baseUrl: string }> {
  const child = spawn("node", ["--import", "tsx", "src/server.ts"], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      PORT: String(port),
      HOST: "127.0.0.1",
      ADMIN_EMAIL,
      ADMIN_PASSWORD,
      ADMIN_SESSION_SECRET,
      GEMINI_API_KEY: "",
      DATABASE_URL: "",
      NODE_ENV: "test",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let logs = "";
  child.stdout?.on("data", (chunk: Buffer) => { logs += chunk.toString(); });
  child.stderr?.on("data", (chunk: Buffer) => { logs += chunk.toString(); });
  const baseUrl = `http://127.0.0.1:${port}`;

  for (let attempt = 0; attempt < 100; attempt++) {
    if (child.exitCode !== null) throw new Error(`Server exited during startup:\n${logs}`);
    try {
      const response = await fetch(`${baseUrl}/api/health`);
      if (response.ok) return { child, output: () => logs, baseUrl };
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }
  child.kill();
  throw new Error(`Server did not become ready:\n${logs}`);
}

test("HTTP API black-box regression suite", async (t) => {
  const port = await unusedPort();
  const server = await startServer(port);
  t.after(async () => {
    if (server.child.exitCode === null) {
      await new Promise<void>((resolve) => {
        const timeout = setTimeout(resolve, 2000);
        server.child.once("exit", () => {
          clearTimeout(timeout);
          resolve();
        });
        server.child.kill();
      });
    }
  });

  const request = (path: string, init?: RequestInit) => fetch(`${server.baseUrl}${path}`, init);
  let cookie = "";
  let templateId = "";
  let specification: Record<string, unknown>;

  await t.test("health endpoint is public and emits baseline security headers", async () => {
    const response = await request("/api/health");
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { status: "ok", ai: "mock", database: "in-memory" });
    assert.equal(response.headers.get("x-content-type-options"), "nosniff");
    assert.equal(response.headers.get("x-frame-options"), "DENY");
  });

  await t.test("unknown routes return the stable JSON not-found response", async () => {
    const response = await request("/api/does-not-exist");
    assert.equal(response.status, 404);
    assert.deepEqual(await response.json(), { error: "Not found", code: "NOT_FOUND" });
  });

  await t.test("protected routes reject requests without a session", async () => {
    const [session, generation] = await Promise.all([
      request("/api/admin/session"),
      request("/api/generate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ prompt: "make a form" }) }),
    ]);
    assert.equal(session.status, 401);
    assert.equal(generation.status, 401);
  });

  await t.test("invalid admin credentials do not issue a session cookie", async () => {
    const response = await request("/api/admin/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: ADMIN_EMAIL, password: "wrong-password" }),
    });
    assert.equal(response.status, 401);
    assert.equal(response.headers.get("set-cookie"), null);
  });

  await t.test("valid admin login normalizes email and creates an HttpOnly session", async () => {
    const response = await request("/api/admin/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: ` ${ADMIN_EMAIL.toUpperCase()} `, password: ADMIN_PASSWORD }),
    });
    assert.equal(response.status, 200);
    assert.deepEqual(without(await response.json(), "createdAt"), { authenticated: true, email: ADMIN_EMAIL, name: "WebCraft Admin", role: "PLATFORM_ADMIN" });
    const setCookie = response.headers.get("set-cookie") ?? "";
    assert.match(setCookie, /wc_session=/);
    assert.match(setCookie, /HttpOnly/i);
    assert.match(setCookie, /SameSite=Strict/i);
    cookie = setCookie.split(";")[0];
    const session = await request("/api/admin/session", { headers: { Cookie: cookie } });
    assert.equal(session.status, 200);
    assert.deepEqual(without(await session.json(), "createdAt"), { authenticated: true, email: ADMIN_EMAIL, name: "WebCraft Admin", role: "PLATFORM_ADMIN" });
  });

  await t.test("invalid generation input maps to a 400 validation response", async () => {
    const response = await request("/api/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookie },
      body: JSON.stringify({ prompt: "hi" }),
    });
    assert.equal(response.status, 400);
    assert.equal((await response.json()).code, "VALIDATION");
  });

  await t.test("valid form generation returns preview and usage", async () => {
    const response = await request("/api/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookie },
      body: JSON.stringify({ prompt: "Create a friendly signup form with email and password", componentType: "FORM" }),
    });
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.spec.type, "FORM");
    assert.match(body.preview.html, /^<!doctype html>/i);
    assert.equal(body.usage.creditsUsed, 1);
    assert.ok(body.usage.inputTokens > 0);
    specification = body.spec;

    const usage = await request("/api/usage", { headers: { Cookie: cookie } });
    assert.equal(usage.status, 200);
    assert.equal((await usage.json()).generations, 1);
  });

  await t.test("template creation validates input and persists an owner-only draft", async () => {
    const invalid = await request("/api/templates", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookie },
      body: JSON.stringify({ title: "Invalid spec", specification: { type: "UNKNOWN", properties: {}, theme: {} } }),
    });
    assert.equal(invalid.status, 400);
    assert.equal((await invalid.json()).code, "VALIDATION");

    const response = await request("/api/templates", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookie },
      body: JSON.stringify({ title: "Signup", specification }),
    });
    assert.equal(response.status, 201);
    const template = await response.json();
    assert.equal(template.title, "Signup");
    assert.equal(template.visibility, "PRIVATE");
    assert.equal(template.status, "DRAFT");
    templateId = template.id;

    const privateEmbed = await request(`/api/embed/${templateId}`);
    assert.equal(privateEmbed.status, 403);
  });

  await t.test("template listing, preview and publication lifecycle remain consistent", async () => {
    const list = await request("/api/templates", { headers: { Cookie: cookie } });
    assert.equal(list.status, 200);
    assert.ok((await list.json()).some((template: { id: string }) => template.id === templateId));

    const preview = await request(`/api/templates/${templateId}/preview`, { headers: { Cookie: cookie } });
    assert.equal(preview.status, 200);
    assert.match((await preview.json()).html, /^<!doctype html>/i);

    const publish = await request(`/api/templates/${templateId}/publish`, {
      method: "POST",
      headers: { Cookie: cookie },
    });
    assert.equal(publish.status, 200);
    assert.equal((await publish.json()).status, "PUBLISHED");

    const embed = await request(`/api/embed/${templateId}`);
    assert.equal(embed.status, 200);
    assert.equal((await embed.json()).id, templateId);
    const html = await request(`/embed/${templateId}`);
    assert.equal(html.status, 200);
    assert.match(html.headers.get("content-type") ?? "", /text\/html/);
  });

  await t.test("requirements analysis creates drafts, enforces review and exports CSV", async () => {
    const create = await request("/api/requirements/projects", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookie },
      body: JSON.stringify({
        title: "Customer Portal",
        inputText: "The system must allow customers to log in with email and password. The system should be fast and accessible. TBD: export format.",
        consentRecorded: true,
      }),
    });
    assert.equal(create.status, 201);
    const project = await create.json();

    const analyze = await request(`/api/requirements/projects/${project.id}/analyze`, {
      method: "POST",
      headers: { Cookie: cookie },
    });
    assert.equal(analyze.status, 200);
    const requirements = await analyze.json();
    assert.ok(requirements.length >= 2);
    assert.ok(requirements.every((item: { status: string }) => item.status === "DRAFT"));

    const csv = await request(`/api/requirements/projects/${project.id}/export.csv`, {
      headers: { Cookie: cookie },
    });
    assert.equal(csv.status, 200);
    assert.match(csv.headers.get("content-type") ?? "", /text\/csv/);
    assert.match(await csv.text(), /customer_portal|Customer Portal|project/i);

    const limit = await request(`/api/requirements/projects/${project.id}/files`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookie },
      body: JSON.stringify({
        files: [1, 2, 3, 4].map((number) => ({
          fileName: `requirements-${number}.txt`,
          contentBase64: Buffer.from("A searchable requirement document.").toString("base64"),
        })),
      }),
    });
    assert.equal(limit.status, 400);
    assert.equal((await limit.json()).code, "VALIDATION");
  });

  await t.test("unpublishing removes the public embed and logout clears browser access", async () => {
    const unpublish = await request(`/api/templates/${templateId}/unpublish`, {
      method: "POST",
      headers: { Cookie: cookie },
    });
    assert.equal(unpublish.status, 200);
    assert.equal((await unpublish.json()).status, "DRAFT");
    assert.equal((await request(`/api/embed/${templateId}`)).status, 403);

    const logout = await request("/api/admin/logout", { method: "POST", headers: { Cookie: cookie } });
    assert.equal(logout.status, 204);
    assert.match(logout.headers.get("set-cookie") ?? "", /Max-Age=0/);
    assert.equal((await request("/api/admin/session")).status, 401);
  });
});
