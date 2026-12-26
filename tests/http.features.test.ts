import assert from "node:assert/strict";
import { spawn, ChildProcess } from "node:child_process";
import { createServer } from "node:net";
import test from "node:test";

const EMAIL = "features@example.com";
const PASSWORD = "feature-test-password";

async function freePort(): Promise<number> {
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = (server.address() as { port: number }).port;
  await new Promise<void>((resolve) => server.close(() => resolve()));
  return port;
}

async function start(): Promise<{ child: ChildProcess; base: string }> {
  const port = await freePort();
  const child = spawn(process.execPath, ["--import", "tsx", "src/server.ts"], {
    cwd: process.cwd(),
    env: { ...process.env, PORT: String(port), HOST: "127.0.0.1", ADMIN_EMAIL: EMAIL, ADMIN_PASSWORD: PASSWORD, GEMINI_API_KEY: "", DATABASE_URL: "", NODE_ENV: "test", USER_CREDIT_LIMIT: "0" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let logs = "";
  child.stdout?.on("data", (c: Buffer) => { logs += c; });
  child.stderr?.on("data", (c: Buffer) => { logs += c; });
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 150; i++) {
    if (child.exitCode !== null) throw new Error(`server exited:\n${logs}`);
    try { if ((await fetch(`${base}/api/health`)).ok) return { child, base }; } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`server did not start:\n${logs}`);
}

test("HTTP: history, sites, headers, CSRF, session revocation and login throttling", async (t) => {
  const { child, base } = await start();
  t.after(async () => { if (child.exitCode === null) { child.kill("SIGTERM"); await new Promise<void>((r) => child.once("exit", () => r())); } });
  const json = (body: unknown, cookie?: string, extra: Record<string, string> = {}) => ({
    method: "POST", headers: { "Content-Type": "application/json", ...(cookie ? { Cookie: cookie } : {}), ...extra }, body: JSON.stringify(body),
  });

  await t.test("sign-in page, public config and user management are wired", async () => {
    const page = await fetch(`${base}/signin`);
    assert.equal(page.status, 200);
    assert.match(await page.text(), /Continue with Google/);
    const config = await (await fetch(`${base}/api/public-config`)).json();
    assert.equal(config.signupOpen, true);
    assert.equal(config.googleEnabled, false); // no Firebase credentials in the test environment
    assert.equal((await fetch(`${base}/api/admin/users`)).status, 401);
    const login = await fetch(`${base}/api/admin/login`, json({ email: EMAIL, password: PASSWORD }, undefined, { Origin: base }));
    assert.equal(login.status, 200);
    const cookie = (login.headers.get("set-cookie") ?? "").split(";")[0];
    const users = await fetch(`${base}/api/admin/users`, { headers: { Cookie: cookie } });
    assert.equal(users.status, 200);
    const rows = await users.json() as Array<{ email: string; role: string }>;
    assert.ok(rows.some((row) => row.email === EMAIL && row.role === "PLATFORM_ADMIN"));
    const google = await fetch(`${base}/api/firebase/session`, json({ idToken: "x" }, undefined, { Origin: base }));
    assert.equal(google.status, 503); // Google sign-in is not configured
  });

  await t.test("security headers and static assets", async () => {
    const page = await fetch(`${base}/`);
    assert.match(page.headers.get("content-security-policy") ?? "", /frame-ancestors 'none'/);
    assert.equal(page.headers.get("x-frame-options"), "DENY");
    assert.equal(page.headers.get("x-powered-by"), null);
    const loader = await fetch(`${base}/loader.js`);
    assert.equal(loader.status, 200);
    assert.match(await loader.text(), /data-site/);
    const invite = await fetch(`${base}/invite/abc`);
    assert.equal(invite.status, 200);
    assert.equal(invite.headers.get("referrer-policy"), "no-referrer");
  });

  let cookie = "";
  await t.test("login issues an opaque server-side session", async () => {
    const response = await fetch(`${base}/api/admin/login`, json({ email: EMAIL, password: PASSWORD }));
    assert.equal(response.status, 200);
    cookie = (response.headers.get("set-cookie") ?? "").split(";")[0];
    assert.match(cookie, /^wc_session=[A-Za-z0-9_-]{40,}$/);
  });

  await t.test("cross-site state-changing requests are refused", async () => {
    const response = await fetch(`${base}/api/generate`, json({ prompt: "a login form" }, cookie, { Origin: "https://evil.example" }));
    assert.equal(response.status, 403);
  });

  let generationId = "";
  await t.test("generation is recorded in history and linked when saved", async () => {
    const generated = await fetch(`${base}/api/generate`, json({ prompt: "a login form for my app", componentType: "FORM" }, cookie));
    assert.equal(generated.status, 200);
    const body = await generated.json();
    generationId = body.generationId;
    assert.ok(generationId && Array.isArray(body.references));
    assert.ok(body.references.length > 0, "curated references were retrieved for the prompt");

    const history = await (await fetch(`${base}/api/history`, { headers: { Cookie: cookie } })).json();
    assert.equal(history.length, 1);
    assert.equal(history[0].prompt, "a login form for my app");

    const saved = await fetch(`${base}/api/templates`, json({ title: "Login", specification: body.spec, generationId }, cookie));
    assert.equal(saved.status, 201);
    const template = await saved.json();
    const detail = await (await fetch(`${base}/api/history/${generationId}`, { headers: { Cookie: cookie } })).json();
    assert.equal(detail.templateId, template.id);
    assert.match(detail.preview.html, /<form/);
  });

  await t.test("history deletion and per-user isolation of ids", async () => {
    assert.equal((await fetch(`${base}/api/history/${generationId}`, { method: "DELETE", headers: { Cookie: cookie } })).status, 204);
    assert.equal((await fetch(`${base}/api/history/${generationId}`, { headers: { Cookie: cookie } })).status, 404);
    assert.equal((await fetch(`${base}/api/history`)).status, 401);
  });

  await t.test("sites running on this computer link instantly and only serve their own origin", async () => {
    const created = await fetch(`${base}/api/sites`, json({ domain: "http://localhost:5173/" }, cookie));
    assert.equal(created.status, 201);
    const site = await created.json();
    assert.equal(site.domain, "localhost:5173");
    assert.equal(site.verified, true);
    assert.equal(site.local, true);
    assert.equal(site.verification, undefined);
    const ok = await fetch(`${base}/api/sites/public/${site.siteKey}/config?path=/`, { headers: { Origin: "http://localhost:5173" } });
    assert.equal(ok.status, 200);
    assert.equal(ok.headers.get("access-control-allow-origin"), "http://localhost:5173");
    assert.equal((await fetch(`${base}/api/sites/public/${site.siteKey}/config?path=/`, { headers: { Origin: "http://localhost:6000" } })).status, 403);
    assert.equal((await fetch(`${base}/api/sites/${site.id}/check-install`, json({}, cookie))).status, 400);
    assert.equal((await fetch(`${base}/api/sites/${site.id}`, { method: "DELETE", headers: { Cookie: cookie } })).status, 204);
  });

  await t.test("sites: link a domain, validation, unverified sites serve nothing", async () => {
    assert.equal((await fetch(`${base}/api/sites`, json({ domain: "10.0.0.5" }, cookie))).status, 400, "private network addresses are never allowed");
    assert.equal((await fetch(`${base}/api/sites`, json({ domain: "intranet.local" }, cookie))).status, 400);
    const created = await fetch(`${base}/api/sites`, json({ domain: "https://www.Example-Shop.com" }, cookie));
    assert.equal(created.status, 201);
    const site = await created.json();
    assert.equal(site.domain, "example-shop.com");
    assert.equal(site.verified, false);
    assert.match(site.snippet, /<script async src="http:\/\/127\.0\.0\.1:\d+\/loader\.js" data-site="wc_/);
    assert.equal(site.verification.dnsHost, "_webcraft.example-shop.com");
    assert.match(site.verification.metaTag, /webcraft-site-verification/);

    const dep = await fetch(`${base}/api/sites/${site.id}/deployments`, json({ templateId: "x", description: "below the header" }, cookie));
    assert.equal(dep.status, 403, "deploying needs a verified site");
    const config = await fetch(`${base}/api/sites/public/${site.siteKey}/config?path=/`, { headers: { Origin: "https://example-shop.com" } });
    assert.equal(config.status, 404, "unverified sites reveal nothing");
    assert.equal((await fetch(`${base}/embed/d/00000000-0000-4000-8000-0000000000aa`)).status, 404);
    const list = await (await fetch(`${base}/api/sites`, { headers: { Cookie: cookie } })).json();
    assert.equal(list.length, 1);
    assert.equal((await fetch(`${base}/api/sites/${site.id}`, { method: "DELETE", headers: { Cookie: cookie } })).status, 204);
  });

  await t.test("logout really revokes the session token", async () => {
    assert.equal((await fetch(`${base}/api/usage`, { headers: { Cookie: cookie } })).status, 200);
    assert.equal((await fetch(`${base}/api/logout`, { method: "POST", headers: { Cookie: cookie } })).status, 204);
    assert.equal((await fetch(`${base}/api/usage`, { headers: { Cookie: cookie } })).status, 401, "the old cookie is dead even if replayed");
  });

  await t.test("invitations: unknown tokens are rejected and Google sign-in is unconfigured here", async () => {
    assert.equal((await fetch(`${base}/api/invitations/preview?token=${"a".repeat(64)}`)).status, 400);
    assert.equal((await fetch(`${base}/api/firebase/session`, json({ idToken: "x" }))).status, 503);
    assert.equal((await fetch(`${base}/api/invitations`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" })).status, 401);
  });

  await t.test("malformed JSON gets a 400 and oversized JSON a 413", async () => {
    const bad = await fetch(`${base}/api/admin/login`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{nope" });
    assert.equal(bad.status, 400);
    const huge = await fetch(`${base}/api/admin/login`, json({ email: "x".repeat(200_000), password: "y" }));
    assert.equal(huge.status, 413);
  });

  await t.test("repeated wrong passwords are throttled", async () => {
    let last = 0;
    for (let i = 0; i < 12; i++) last = (await fetch(`${base}/api/admin/login`, json({ email: `nobody${i}@example.com`, password: "wrong" }))).status;
    assert.equal(last, 429);
  });
});
