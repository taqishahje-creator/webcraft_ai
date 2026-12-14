/**
 * ============================================================================
 * ROLE    : HTTP layer (Express). Entry point:  npm run dev
 *
 * Routes are thin: parse request -> call a Facade -> send JSON. No business
 * logic here. Domain errors are mapped to HTTP status codes in ONE place (the
 * error handler at the bottom).
 * ============================================================================
 */
import "dotenv/config";
import express, { NextFunction, Request, RequestHandler, Response } from "express";
import path from "node:path";
import { getContainer } from "./container";
import { DomainError } from "./domain/errors";

const app = express();
app.use(express.json({ limit: "14mb" })); // bounded JSON upload; 10 MB base64 files plus overhead
app.use((_req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  if (_req.path.startsWith("/embed/")) res.setHeader("Content-Security-Policy", "frame-ancestors *");
  else res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  next();
});
app.use(express.static(path.join(process.cwd(), "public"))); // the demo web page

app.get("/api/health", (_req, res) => {
  res.json({ status: "ok", ai: process.env.GEMINI_API_KEY ? "gemini" : "mock", database: process.env.MONGODB_URI ? "mongodb" : "in-memory" });
});

/**
 * Minimal in-memory rate limiter (per client IP). Protects the paid AI route from
 * abuse. For multiple server instances use a shared store (e.g. Redis) instead.
 */
function rateLimit(maxRequests: number, windowMs: number): RequestHandler {
  const hits = new Map<string, { count: number; resetAt: number }>();
  return (req, res, next) => {
    const key = req.ip ?? "unknown";
    const now = Date.now();
    const entry = hits.get(key);
    if (!entry || entry.resetAt < now) { hits.set(key, { count: 1, resetAt: now + windowMs }); return next(); }
    if (++entry.count > maxRequests) return res.status(429).json({ error: "Too many requests, slow down.", code: "RATE_LIMIT" });
    next();
  };
}

const ADMIN_COOKIE = "wc_admin_session";
const FIREBASE_COOKIE = "wc_firebase_session";

/** Wrap async handlers so a rejected promise reaches the error handler. */
const wrap = (fn: (req: Request, res: Response) => Promise<unknown>): RequestHandler =>
  (req, res, next) => fn(req, res).catch(next);

/** Read the signed, HttpOnly admin cookie and verify it -> Session. */
function adminTokenOf(req: Request): string | undefined {
  const entry = req.headers.cookie?.split(";").map((part) => part.trim())
    .find((part) => part.startsWith(`${ADMIN_COOKIE}=`));
  if (!entry) return undefined;
  try { return decodeURIComponent(entry.slice(ADMIN_COOKIE.length + 1)); }
  catch { return undefined; }
}

function firebaseTokenOf(req: Request): string | undefined {
  const entry = req.headers.cookie?.split(";").map((part) => part.trim())
    .find((part) => part.startsWith(`${FIREBASE_COOKIE}=`));
  if (!entry) return undefined;
  try { return decodeURIComponent(entry.slice(FIREBASE_COOKIE.length + 1)); }
  catch { return undefined; }
}

async function sessionOf(req: Request) {
  const { auth, firebaseAuth } = await getContainer();
  const firebaseSession = await firebaseAuth.verifySession(firebaseTokenOf(req));
  if (firebaseSession) {
    const user = await (await getContainer()).db.findUser(firebaseSession.userId);
    if (user) return firebaseSession;
  }
  return auth.verifySession(adminTokenOf(req));
}

// ---------- Admin-only sign in; there is no public registration route ----------
app.post("/api/admin/login", rateLimit(5, 15 * 60_000), wrap(async (req, res) => {
  const { adminAuth } = await getContainer();
  const token = adminAuth.authenticate(req.body?.email, req.body?.password);
  if (!token) return res.status(401).json({ error: "Invalid email or password.", code: "UNAUTHORIZED" });
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Set-Cookie", `${ADMIN_COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Strict; Max-Age=28800${secure}`);
  res.json({ authenticated: true, email: adminAuth.email });
}));

app.get("/api/admin/session", wrap(async (req, res) => {
  await sessionOf(req);
  const { adminAuth } = await getContainer();
  res.setHeader("Cache-Control", "no-store");
  res.json({ authenticated: true, email: adminAuth.email });
}));

app.post("/api/admin/logout", (_req, res) => {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  res.setHeader("Set-Cookie", `${ADMIN_COOKIE}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT${secure}`);
  res.status(204).end();
});

app.post("/api/firebase/session", wrap(async (req, res) => {
  const { firebaseAuth } = await getContainer();
  const result = await firebaseAuth.createSession(req.body?.idToken);
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Set-Cookie", `${FIREBASE_COOKIE}=${encodeURIComponent(result.token)}; Path=/; HttpOnly; SameSite=Strict; Max-Age=28800${secure}`);
  res.json({ authenticated: true, email: result.user.email, name: result.user.name, role: result.user.role ?? "STANDARD_USER" });
}));

app.post("/api/firebase/logout", (_req, res) => {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  res.setHeader("Set-Cookie", `${FIREBASE_COOKIE}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT${secure}`);
  res.status(204).end();
});

app.get("/api/firebase/session", wrap(async (req, res) => {
  const session = await sessionOf(req);
  const { db } = await getContainer();
  const user = await db.findUser(session.userId);
  if (!user) throw new Error("Firebase user was not found.");
  res.setHeader("Cache-Control", "no-store");
  res.json({ authenticated: true, email: user.email, name: user.name, role: user.role ?? "STANDARD_USER" });
}));

// ---------- Invite-only account foundation ----------
app.post("/api/invitations", wrap(async (req, res) => {
  const session = await sessionOf(req);
  const { invitations } = await getContainer();
  const appBaseUrl = process.env.APP_BASE_URL ?? `${req.protocol}://${req.get("host")}`;
  const result = await invitations.create(session, req.body?.email, appBaseUrl);
  res.status(201).json({
    id: result.invitation.id,
    email: result.invitation.email,
    expiresAt: result.invitation.expiresAt,
    status: result.invitation.status,
    // The real email provider will receive this link. It is not stored in logs.
    link: process.env.NODE_ENV === "test" ? result.link : undefined,
  });
}));

app.get("/api/invitations", wrap(async (req, res) => {
  const session = await sessionOf(req);
  const { invitations } = await getContainer();
  res.json(await invitations.list(session));
}));

app.post("/api/invitations/:id/revoke", wrap(async (req, res) => {
  const session = await sessionOf(req);
  const { invitations } = await getContainer();
  await invitations.revoke(session, req.params.id);
  res.status(204).end();
}));

app.post("/api/invitations/accept", wrap(async (req, res) => {
  const { invitations } = await getContainer();
  const user = await invitations.accept(
    req.body?.token,
    req.body?.name,
    req.body?.externalIdentityId ?? ""
  );
  res.status(201).json({ id: user.id, email: user.email, role: user.role });
}));

app.post("/api/account/export-delete", wrap(async (req, res) => {
  const session = await sessionOf(req);
  const { invitations } = await getContainer();
  const result = await invitations.exportAndDelete(session);
  res.json(result);
}));

// ---------- Requirements analysis workflow ----------
app.post("/api/requirements/projects", wrap(async (req, res) => {
  const session = await sessionOf(req);
  const { requirements } = await getContainer();
  res.status(201).json(await requirements.createProject(
    session,
    req.body?.title,
    req.body?.inputText,
    req.body?.consentRecorded === true
  ));
}));

app.get("/api/requirements/projects", wrap(async (req, res) => {
  const session = await sessionOf(req);
  const { requirements } = await getContainer();
  res.json(await requirements.listProjects(session));
}));

app.post("/api/requirements/projects/:id/files", wrap(async (req, res) => {
  const session = await sessionOf(req);
  const { db, documents } = await getContainer();
  const project = await db.findRequirementsProject(req.params.id);
  if (!project) return res.status(404).json({ error: "Requirements project was not found.", code: "NOT_FOUND" });
  if (project.ownerId !== session.userId) return res.status(403).json({ error: "You do not own this requirements project.", code: "FORBIDDEN" });
  const files = req.body?.files;
  if (!Array.isArray(files)) return res.status(400).json({ error: "files must be an array.", code: "VALIDATION" });
  if (files.length > 3) return res.status(400).json({ error: "A maximum of 3 files is allowed per analysis.", code: "VALIDATION" });
  const extracted = [];
  for (const file of files) {
    extracted.push(await documents.extract(file.fileName, file.contentBase64));
  }
  const separator = project.inputText.trim() ? "\n\n" : "";
  await db.saveRequirementsProject({
    ...project,
    inputText: `${project.inputText}${separator}${extracted.map((file) => `SOURCE FILE: ${file.fileName}\n${file.text}`).join("\n\n")}`,
    updatedAt: new Date(),
  });
  res.json({ files: extracted.map((file) => ({ fileName: file.fileName, pageCount: file.pageCount, textLength: file.text.length })) });
}));

app.post("/api/requirements/projects/:id/analyze", wrap(async (req, res) => {
  const session = await sessionOf(req);
  const { requirements } = await getContainer();
  res.json(await requirements.analyzeProject(session, req.params.id));
}));

app.get("/api/requirements/projects/:id", wrap(async (req, res) => {
  const session = await sessionOf(req);
  const { requirements } = await getContainer();
  const items = await requirements.analyzeProject(session, req.params.id);
  const projects = await requirements.listProjects(session);
  const project = projects.find((candidate) => candidate.id === req.params.id);
  if (!project) return res.status(404).json({ error: "Requirements project was not found.", code: "NOT_FOUND" });
  res.json({ project, requirements: items });
}));

app.put("/api/requirements/projects/:projectId/requirements/:requirementId", wrap(async (req, res) => {
  const session = await sessionOf(req);
  const { requirements } = await getContainer();
  res.json(await requirements.updateRequirement(session, req.params.projectId, req.params.requirementId, req.body));
}));

app.delete("/api/requirements/projects/:id", wrap(async (req, res) => {
  const session = await sessionOf(req);
  const { requirements } = await getContainer();
  await requirements.deleteProject(session, req.params.id);
  res.status(204).end();
}));

app.get("/api/requirements/projects/:id/export.csv", wrap(async (req, res) => {
  const session = await sessionOf(req);
  const { requirements } = await getContainer();
  const csv = await requirements.csv(session, req.params.id);
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="requirements-${req.params.id}.csv"`);
  res.send(csv);
}));

// ---------- AI: generate a spec + preview (not saved yet) ----------
app.post("/api/generate", rateLimit(Number(process.env.GENERATE_LIMIT_PER_MIN ?? 10), 60_000), wrap(async (req, res) => {
  const session = await sessionOf(req);                    // must be logged in
  const { generation, preview, db } = await getContainer();
  const { prompt, componentType, style } = req.body;
  const result = await generation.generateWithUsage({ prompt, componentType, style }); // Facade #1
  await db.recordUsage(session.userId, result.usage.inputTokens, result.usage.outputTokens, result.usage.creditsUsed);
  res.json({ spec: result.specification, preview: preview.createPreview(result.specification), usage: result.usage });
}));

// ---------- Templates (Facade #2) ----------
app.post("/api/templates", wrap(async (req, res) => {
  const session = await sessionOf(req);
  const { templates } = await getContainer();
  res.status(201).json(await templates.createTemplate(session, { title: req.body.title ?? "Untitled", specification: req.body.specification }));
}));

app.get("/api/templates", wrap(async (req, res) => {
  const session = await sessionOf(req);
  res.json(await (await getContainer()).templates.listTemplates(session));
}));

app.get("/api/usage", wrap(async (req, res) => {
  const session = await sessionOf(req);
  res.json(await (await getContainer()).db.getUsageSummary(session.userId));
}));

app.get("/api/public/templates", wrap(async (_req, res) => {
  res.json(await (await getContainer()).db.queryPublicTemplates(100));
}));

app.get("/api/public/forms", wrap(async (_req, res) => {
  const templates = await (await getContainer()).db.queryPublicTemplates(100);
  res.json(templates.filter((template) => template.componentType === "FORM"));
}));

app.get("/api/design-starters", wrap(async (req, res) => {
  await sessionOf(req);
  res.setHeader("Cache-Control", "private, max-age=300");
  res.json((await getContainer()).designStarters.listStarters());
}));

app.get("/api/templates/:id", wrap(async (req, res) => {
  const session = await sessionOf(req);
  res.json(await (await getContainer()).templates.getTemplate(session, req.params.id));
}));

app.put("/api/templates/:id", wrap(async (req, res) => {
  const session = await sessionOf(req);
  res.json(await (await getContainer()).templates.updateTemplate(session, req.params.id, req.body));
}));

app.delete("/api/templates/:id", wrap(async (req, res) => {
  const session = await sessionOf(req);
  await (await getContainer()).templates.deleteTemplate(session, req.params.id);
  res.status(204).end();
}));

app.post("/api/templates/:id/publish", wrap(async (req, res) => {
  const session = await sessionOf(req);
  res.json(await (await getContainer()).templates.publishTemplate(session, req.params.id));
}));

app.post("/api/templates/:id/unpublish", wrap(async (req, res) => {
  const session = await sessionOf(req);
  res.json(await (await getContainer()).templates.unpublishTemplate(session, req.params.id));
}));

app.get("/api/templates/:id/preview", wrap(async (req, res) => {
  const session = await sessionOf(req);
  res.json(await (await getContainer()).templates.previewTemplate(session, req.params.id));
}));

// ---------- Public embed (no login; only PUBLISHED + PUBLIC templates) ----------
app.options("/api/embed/:id", (_req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  res.setHeader("Access-Control-Max-Age", "86400");
  res.status(204).end();
});
app.get("/api/embed/:id", wrap(async (req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  const { embed } = await getContainer();
  res.json(await embed.buildEmbedResponse(req.params.id, req.headers.origin ?? null));
}));

app.get("/embed/:id", wrap(async (req, res) => {
  const { embed } = await getContainer();
  const result = await embed.buildEmbedResponse(req.params.id, req.headers.origin ?? null);
  res.type("html").send(result.html);
}));

app.use((_req, res) => res.status(404).json({ error: "Not found", code: "NOT_FOUND" }));

// ---------- Central error handler: DomainError.code -> HTTP status ----------
const STATUS: Record<string, number> = {
  VALIDATION: 400, UNAUTHORIZED: 401, FORBIDDEN: 403, NOT_FOUND: 404, PARSE: 502, AI_PROVIDER: 502, SERVICE_UNAVAILABLE: 503,
};
app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (err instanceof DomainError) return res.status(STATUS[err.code] ?? 500).json({ error: err.message, code: err.code });
  console.error(err);
  res.status(500).json({ error: "Internal error" });
});

const port = Number(process.env.PORT ?? 3000);
// Bind to localhost by default so the dev server is not exposed to your network.
// Set HOST=0.0.0.0 only when deploying behind a proper reverse proxy / platform.
const host = process.env.HOST ?? "127.0.0.1";

// Build the object graph NOW (not on the first request) so the log shows which
// database/AI were picked, and a bad MONGODB_URI fails fast instead of on first use.
if (!process.env.VERCEL) {
  getContainer()
    .then(() => app.listen(port, host, () => console.log(`[webcraft] running at http://${host}:${port}`)))
    .catch((err) => { console.error("[webcraft] startup failed:", err.message); process.exit(1); });
}

export default app;
