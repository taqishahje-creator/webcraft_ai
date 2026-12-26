/**
 * ============================================================================
 * ROLE    : HTTP layer (Express). Entry point:  npm run dev
 *
 * Routes are thin: parse request -> call a Facade -> send JSON. No business
 * logic here. Domain errors are mapped to HTTP status codes in ONE place (the
 * error handler at the bottom).
 * ============================================================================
 */
import { isLocalSiteDomain } from "./domain/siteDomain";
import "dotenv/config";
import express, { NextFunction, Request, RequestHandler, Response } from "express";
import path from "node:path";
import { getContainer } from "./container";
import { loadConfig } from "./config";
import { DomainError, RateLimitError, ValidationError } from "./domain/errors";
import { Site, Template } from "./domain/models";

const config = loadConfig(process.env);
const app = express();
app.disable("x-powered-by");
app.set("trust proxy", config.trustProxy);

// ---------------------------------------------------------------------------
// Security headers
// ---------------------------------------------------------------------------
const APP_CSP = [
  "default-src 'self'",
  // The studio UI uses inline scripts/styles; Firebase loads its SDK from gstatic and apis.google.com.
  "script-src 'self' 'unsafe-inline' https://www.gstatic.com https://apis.google.com",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: https:",
  "font-src 'self' data:",
  "connect-src 'self' https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://www.googleapis.com https://*.firebaseapp.com",
  "frame-src 'self' about: https://*.firebaseapp.com https://accounts.google.com",
  "frame-ancestors 'none'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join("; ");

/** CSP for generated designs: they may run their own inline script and load https images, but cannot call out. */
const embedCsp = (ancestors: string) =>
  `default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src https: data:; font-src https: data:; form-action 'none'; base-uri 'none'; frame-ancestors ${ancestors}`;

app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=()");
  if (config.isProduction) res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  if (req.path.startsWith("/embed/")) {
    res.setHeader("Content-Security-Policy", embedCsp("*"));
  } else {
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Content-Security-Policy", APP_CSP);
  }
  next();
});

// Bodies are small by default; only the document-upload route may be large.
const smallJson = express.json({ limit: "100kb" });
const uploadJson = express.json({ limit: Math.ceil(config.maxUploadBytes * 3 * 1.4) + 100_000 });
app.use((req, res, next) => (/^\/api\/requirements\/projects\/[^/]+\/files$/.test(req.path) ? uploadJson : smallJson)(req, res, next));

/**
 * CSRF defence in depth (cookies are already SameSite=Strict): a browser request that
 * changes state must come from our own origin.
 */
app.use((req, res, next) => {
  if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return next();
  const origin = req.headers.origin;
  if (!origin) return next();
  try {
    const host = new URL(origin).host;
    const allowed = new Set([req.get("host"), config.appBaseUrl ? new URL(config.appBaseUrl).host : undefined]);
    if (allowed.has(host)) return next();
  } catch { /* malformed Origin falls through to the refusal */ }
  res.status(403).json({ error: "Cross-site request refused.", code: "FORBIDDEN" });
});

app.use(express.static(path.join(process.cwd(), "public"), { index: "index.html" }));

app.get("/api/health", (_req, res) => {
  res.json({ status: "ok", ai: config.geminiApiKey ? "gemini" : "mock", database: config.databaseUrl ? "postgres" : "in-memory" });
});

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
const SESSION_COOKIE = "wc_session";

/** Wrap async handlers so a rejected promise reaches the error handler. */
const wrap = (fn: (req: Request, res: Response) => Promise<unknown>): RequestHandler =>
  (req, res, next) => fn(req, res).catch(next);

/**
 * Count a hit against a shared (database-backed) window, so limits hold across
 * server instances. Fails OPEN if the limiter store is down: availability first.
 */
async function hit(key: string, max: number, windowMs: number): Promise<void> {
  const { db } = await getContainer();
  try {
    const { count } = await db.incrementRateLimit(key, windowMs);
    if (count > max) throw new RateLimitError("Too many requests, slow down.");
  } catch (error) {
    if (error instanceof RateLimitError) throw error;
    console.error("[webcraft] rate limiter unavailable:", (error as Error).message);
  }
}

const limitByIp = (scope: string, max: number, windowMs: number): RequestHandler =>
  (req, _res, next) => { hit(`${scope}:${req.ip ?? "unknown"}`, max, windowMs).then(() => next(), next); };

function cookieToken(req: Request): string | undefined {
  const entry = req.headers.cookie?.split(";").map((part) => part.trim()).find((part) => part.startsWith(`${SESSION_COOKIE}=`));
  if (!entry) return undefined;
  try { return decodeURIComponent(entry.slice(SESSION_COOKIE.length + 1)); } catch { return undefined; }
}

function setSessionCookie(res: Response, token: string, maxAgeSeconds: number): void {
  const secure = config.cookieSecure ? "; Secure" : "";
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Set-Cookie", `${SESSION_COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAgeSeconds}${secure}`);
}

function clearSessionCookie(res: Response): void {
  const secure = config.cookieSecure ? "; Secure" : "";
  res.setHeader("Set-Cookie", `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT${secure}`);
}

async function sessionOf(req: Request) {
  const { auth } = await getContainer();
  return auth.verifySession(cookieToken(req));
}

const appBase = (req: Request) => config.appBaseUrl ?? `${req.protocol}://${req.get("host")}`;

const siteView = (site: Site, base: string, sites: { snippet(site: Site, base: string): string }) => ({
  id: site.id,
  domain: site.domain,
  siteKey: site.siteKey,
  verified: Boolean(site.verifiedAt),
  verifiedAt: site.verifiedAt,
  verifiedVia: site.verifiedVia,
  local: isLocalSiteDomain(site.domain),
  createdAt: site.createdAt,
  snippet: sites.snippet(site, base),
  // Proof of ownership: publish ONE of these.
  verification: site.verifiedAt ? undefined : {
    dnsHost: `_webcraft.${site.domain}`,
    dnsValue: `webcraft-verification=${site.verificationToken}`,
    metaTag: `<meta name="webcraft-site-verification" content="${site.verificationToken}">`,
  },
});

async function userView(userId: string) {
  const { db } = await getContainer();
  const user = await db.findUser(userId);
  if (!user) throw new Error("User was not found.");
  return { authenticated: true, email: user.email, name: user.name, role: user.role ?? "STANDARD_USER", createdAt: user.createdAt };
}

async function startSession(req: Request, res: Response, userId: string, kind: "ADMIN" | "GOOGLE") {
  const { sessions } = await getContainer();
  const { token } = await sessions.create(userId, kind, req.get("user-agent") ?? undefined);
  setSessionCookie(res, token, sessions.maxAgeSeconds);
}

// ---------------------------------------------------------------------------
// Authentication
// ---------------------------------------------------------------------------
const ADMIN_USER_ID_LAZY = async () => (await import("./container")).ADMIN_USER_ID;

app.post("/api/admin/login", limitByIp("login", 10, 15 * 60_000), wrap(async (req, res) => {
  const { adminAuth } = await getContainer();
  const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase().slice(0, 200) : "";
  // A second window per target account blunts password guessing spread over many IPs.
  await hit(`login-account:${email}`, 8, 15 * 60_000);
  if (!adminAuth.verifyCredentials(req.body?.email, req.body?.password)) {
    return res.status(401).json({ error: "Invalid email or password.", code: "UNAUTHORIZED" });
  }
  await startSession(req, res, await ADMIN_USER_ID_LAZY(), "ADMIN");
  res.json(await userView(await ADMIN_USER_ID_LAZY()));
}));

const sessionRoute = wrap(async (req, res) => {
  const session = await sessionOf(req);
  res.setHeader("Cache-Control", "no-store");
  res.json(await userView(session.userId));
});
app.get("/api/admin/session", sessionRoute);
app.get("/api/firebase/session", sessionRoute);
app.get("/api/session", sessionRoute);

app.post("/api/firebase/session", limitByIp("google-login", 20, 15 * 60_000), wrap(async (req, res) => {
  const { firebaseAuth } = await getContainer();
  const { user, created } = await firebaseAuth.signIn(req.body?.idToken);
  await startSession(req, res, user.id, "GOOGLE");
  res.status(created ? 201 : 200).json({ ...(await userView(user.id)), created });
}));

// What the sign-in page needs to know before anyone is signed in.
app.get("/api/public-config", wrap(async (_req, res) => {
  const { firebaseAuth } = await getContainer();
  res.json({ googleEnabled: firebaseAuth.isConfigured, signupOpen: firebaseAuth.signupOpen, localSites: config.allowLocalSites });
}));

// The sign-in page (landing page buttons link here).
app.get(["/signin", "/signup"], (_req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.sendFile(path.join(process.cwd(), "public", "signin.html"));
});

// ---------------------------------------------------------------------------
// User management (platform administrator)
// ---------------------------------------------------------------------------
app.get("/api/admin/users", wrap(async (req, res) => {
  const session = await sessionOf(req);
  const { userAdmin } = await getContainer();
  res.json(await userAdmin.list(session));
}));

app.post("/api/admin/users/:id/suspend", wrap(async (req, res) => {
  const session = await sessionOf(req);
  const { userAdmin } = await getContainer();
  await userAdmin.setDisabled(session, req.params.id, true);
  res.status(204).end();
}));

app.post("/api/admin/users/:id/reactivate", wrap(async (req, res) => {
  const session = await sessionOf(req);
  const { userAdmin } = await getContainer();
  await userAdmin.setDisabled(session, req.params.id, false);
  res.status(204).end();
}));

app.delete("/api/admin/users/:id", wrap(async (req, res) => {
  const session = await sessionOf(req);
  const { userAdmin } = await getContainer();
  await userAdmin.remove(session, req.params.id);
  res.status(204).end();
}));

const logoutRoute: RequestHandler = wrap(async (req, res) => {
  const { sessions } = await getContainer();
  await sessions.revoke(cookieToken(req));
  clearSessionCookie(res);
  res.status(204).end();
});
app.post("/api/admin/logout", logoutRoute);
app.post("/api/firebase/logout", logoutRoute);
app.post("/api/logout", logoutRoute);

app.post("/api/logout-all", wrap(async (req, res) => {
  const session = await sessionOf(req);
  const { sessions } = await getContainer();
  await sessions.revokeAll(session.userId);
  clearSessionCookie(res);
  res.status(204).end();
}));

// ---------------------------------------------------------------------------
// Invite-only accounts
// ---------------------------------------------------------------------------
app.post("/api/invitations", wrap(async (req, res) => {
  const session = await sessionOf(req);
  const { invitations } = await getContainer();
  const result = await invitations.create(session, req.body?.email, appBase(req));
  res.status(201).json({
    id: result.invitation.id, email: result.invitation.email, expiresAt: result.invitation.expiresAt,
    status: result.invitation.status, link: result.link, emailSent: result.emailSent,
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

app.get("/api/invitations/preview", limitByIp("invite-preview", 30, 60_000), wrap(async (req, res) => {
  const { invitations } = await getContainer();
  res.setHeader("Cache-Control", "no-store");
  res.json(await invitations.preview(req.query.token));
}));

app.post("/api/invitations/accept", limitByIp("invite-accept", 10, 15 * 60_000), wrap(async (req, res) => {
  const { invitations } = await getContainer();
  const user = await invitations.accept(req.body?.token, req.body?.idToken, req.body?.name);
  await startSession(req, res, user.id, "GOOGLE");
  res.status(201).json({ id: user.id, email: user.email, role: user.role, name: user.name });
}));

// The invitation page. The token is in the URL, so never leak it through the Referer header.
app.get("/invite/:token", (_req, res) => {
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("Cache-Control", "no-store");
  res.sendFile(path.join(process.cwd(), "public", "invite.html"));
});

app.post("/api/account/export-delete", wrap(async (req, res) => {
  const session = await sessionOf(req);
  const { invitations } = await getContainer();
  const result = await invitations.exportAndDelete(session);
  clearSessionCookie(res);
  res.json(result);
}));

// ---------------------------------------------------------------------------
// Requirements analysis workflow
// ---------------------------------------------------------------------------
app.post("/api/requirements/projects", wrap(async (req, res) => {
  const session = await sessionOf(req);
  const { requirements } = await getContainer();
  res.status(201).json(await requirements.createProject(session, req.body?.title, req.body?.inputText, req.body?.consentRecorded === true));
}));

app.get("/api/requirements/projects", wrap(async (req, res) => {
  const session = await sessionOf(req);
  const { requirements } = await getContainer();
  res.json(await requirements.listProjects(session));
}));

app.post("/api/requirements/projects/:id/files", wrap(async (req, res) => {
  const session = await sessionOf(req);
  const { requirements, documents } = await getContainer();
  const files = req.body?.files;
  if (!Array.isArray(files)) throw new ValidationError("files must be an array.");
  if (files.length < 1 || files.length > 3) throw new ValidationError("Between 1 and 3 files are allowed per upload.");
  const extracted = [];
  for (const file of files) {
    if (typeof file?.fileName !== "string" || typeof file?.contentBase64 !== "string") throw new ValidationError("Each file needs a fileName and contentBase64.");
    extracted.push(await documents.extract(file.fileName, file.contentBase64));
  }
  await requirements.appendSources(session, req.params.id, extracted);
  res.json({ files: extracted.map((file) => ({ fileName: file.fileName, pageCount: file.pageCount, textLength: file.text.length })) });
}));

app.post("/api/requirements/projects/:id/analyze", wrap(async (req, res) => {
  const session = await sessionOf(req);
  const { requirements } = await getContainer();
  res.json(await requirements.analyzeProject(session, req.params.id, req.body?.reanalyze === true));
}));

app.get("/api/requirements/projects/:id", wrap(async (req, res) => {
  const session = await sessionOf(req);
  const { requirements } = await getContainer();
  res.json(await requirements.getProjectDetail(session, req.params.id));
}));

app.put("/api/requirements/projects/:projectId/requirements/:requirementId", wrap(async (req, res) => {
  const session = await sessionOf(req);
  const { requirements } = await getContainer();
  res.json(await requirements.updateRequirement(session, req.params.projectId, req.params.requirementId, req.body ?? {}));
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
  res.setHeader("Content-Disposition", `attachment; filename="requirements-${req.params.id.replace(/[^A-Za-z0-9-]/g, "")}.csv"`);
  res.send(csv);
}));

// ---------------------------------------------------------------------------
// AI: generate a spec + preview (not saved as a template yet, but recorded in history)
// ---------------------------------------------------------------------------
app.post("/api/generate", wrap(async (req, res) => {
  const session = await sessionOf(req);
  await hit(`generate:${session.userId}`, config.generateLimitPerMin, 60_000);
  const { generation, preview, usage, history } = await getContainer();
  await usage.assertCanGenerate(session);
  const { prompt, componentType, style } = req.body ?? {};
  const result = await generation.generateWithUsage({
    prompt, componentType, style: typeof style === "string" ? style : undefined, userId: session.userId,
  });
  await usage.record(session, result.usage);
  const entry = await history.record(session, { prompt, style: typeof style === "string" ? style : undefined, specification: result.specification, ...result.usage });
  res.json({
    spec: result.specification, preview: preview.createPreview(result.specification),
    usage: result.usage, references: result.references, generationId: entry.id,
  });
}));

app.get("/api/history", wrap(async (req, res) => {
  const session = await sessionOf(req);
  const { history } = await getContainer();
  res.json(await history.list(session, Number(req.query.limit ?? 30), Number(req.query.offset ?? 0)));
}));
app.get("/api/history/:id", wrap(async (req, res) => {
  const session = await sessionOf(req);
  const { history, preview } = await getContainer();
  const entry = await history.get(session, req.params.id);
  res.json({ ...entry, preview: preview.createPreview(entry.specification) });
}));
app.delete("/api/history/:id", wrap(async (req, res) => {
  const session = await sessionOf(req);
  const { history } = await getContainer();
  await history.delete(session, req.params.id);
  res.status(204).end();
}));

// ---------------------------------------------------------------------------
// Templates (Facade #2)
// ---------------------------------------------------------------------------
app.post("/api/templates", wrap(async (req, res) => {
  const session = await sessionOf(req);
  const { templates } = await getContainer();
  res.status(201).json(await templates.createTemplate(session, {
    title: req.body?.title ?? "Untitled", specification: req.body?.specification,
    generationId: typeof req.body?.generationId === "string" ? req.body.generationId : undefined,
  }));
}));

app.get("/api/templates", wrap(async (req, res) => {
  const session = await sessionOf(req);
  res.json(await (await getContainer()).templates.listTemplates(session));
}));

app.get("/api/usage", wrap(async (req, res) => {
  const session = await sessionOf(req);
  res.json(await (await getContainer()).usage.summary(session));
}));

/** Public catalog entries never expose who owns them. */
const publicView = ({ ownerId: _ownerId, ...template }: Template) => template;

app.get("/api/public/templates", wrap(async (_req, res) => {
  res.json((await (await getContainer()).db.queryPublicTemplates(100)).map(publicView));
}));

app.get("/api/public/forms", wrap(async (_req, res) => {
  const templates = await (await getContainer()).db.queryPublicTemplates(100);
  res.json(templates.filter((template) => template.componentType === "FORM").map(publicView));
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
  res.json(await (await getContainer()).templates.updateTemplate(session, req.params.id, req.body ?? {}));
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

// ---------------------------------------------------------------------------
// Linked websites: verify ownership, then deploy designs where the owner describes
// ---------------------------------------------------------------------------
app.get("/api/sites", wrap(async (req, res) => {
  const session = await sessionOf(req);
  const { sites } = await getContainer();
  const base = appBase(req);
  const list = await sites.listSites(session);
  const result = [];
  for (const site of list) result.push({ ...siteView(site, base, sites), deployments: await sites.listDeployments(session, site.id) });
  res.json(result);
}));

app.post("/api/sites", limitByIp("site-add", 20, 60 * 60_000), wrap(async (req, res) => {
  const session = await sessionOf(req);
  const { sites } = await getContainer();
  res.status(201).json({ ...siteView(await sites.addSite(session, req.body?.domain), appBase(req), sites), deployments: [] });
}));

app.post("/api/sites/:id/verify", limitByIp("site-verify", 20, 10 * 60_000), wrap(async (req, res) => {
  const session = await sessionOf(req);
  const { sites } = await getContainer();
  const result = await sites.verify(session, req.params.id);
  res.json({ verified: result.verified, method: result.method, message: result.message, site: siteView(result.site, appBase(req), sites) });
}));

app.post("/api/sites/:id/check-install", limitByIp("site-check", 20, 10 * 60_000), wrap(async (req, res) => {
  const session = await sessionOf(req);
  const { sites } = await getContainer();
  res.json(await sites.checkInstall(session, req.params.id));
}));

app.delete("/api/sites/:id", wrap(async (req, res) => {
  const session = await sessionOf(req);
  await (await getContainer()).sites.removeSite(session, req.params.id);
  res.status(204).end();
}));

app.post("/api/sites/:id/deployments", wrap(async (req, res) => {
  const session = await sessionOf(req);
  const { sites } = await getContainer();
  res.status(201).json(await sites.createDeployment(session, req.params.id, req.body ?? {}));
}));

app.put("/api/deployments/:id", wrap(async (req, res) => {
  const session = await sessionOf(req);
  res.json(await (await getContainer()).sites.updateDeployment(session, req.params.id, req.body ?? {}));
}));

app.delete("/api/deployments/:id", wrap(async (req, res) => {
  const session = await sessionOf(req);
  await (await getContainer()).sites.deleteDeployment(session, req.params.id);
  res.status(204).end();
}));

/** Called by loader.js on the owner's website. Only the verified domain gets an answer. */
app.get("/api/sites/public/:siteKey/config", wrap(async (req, res) => {
  const { sites } = await getContainer();
  const origin = req.headers.origin ?? null;
  const result = await sites.publicConfig(req.params.siteKey, origin, req.query.path);
  res.setHeader("Access-Control-Allow-Origin", result.origin);
  res.setHeader("Vary", "Origin");
  res.setHeader("Cache-Control", "public, max-age=30");
  res.json({ deployments: result.deployments });
}));

/** The iframe content for one deployment; framing is restricted to the verified domain. */
app.get("/embed/d/:deploymentId", wrap(async (req, res) => {
  const { sites } = await getContainer();
  const { html, frameAncestors } = await sites.embedForDeployment(req.params.deploymentId);
  res.setHeader("Content-Security-Policy", embedCsp(frameAncestors.join(" ")));
  res.setHeader("Cache-Control", "no-cache");
  res.type("html").send(html);
}));

// ---------------------------------------------------------------------------
// Public embed (no login; only PUBLISHED + PUBLIC templates)
// ---------------------------------------------------------------------------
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

// ---------------------------------------------------------------------------
// Central error handler: DomainError.code -> HTTP status
// ---------------------------------------------------------------------------
const STATUS: Record<string, number> = {
  VALIDATION: 400, UNAUTHORIZED: 401, QUOTA_EXCEEDED: 402, FORBIDDEN: 403, NOT_FOUND: 404, RATE_LIMIT: 429,
  PARSE: 502, AI_PROVIDER: 502, SERVICE_UNAVAILABLE: 503,
};
app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (err instanceof DomainError) return res.status(STATUS[err.code] ?? 500).json({ error: err.message, code: err.code });
  const parseError = err as { type?: string; status?: number };
  if (parseError?.type === "entity.too.large") return res.status(413).json({ error: "The request is too large.", code: "VALIDATION" });
  if (parseError?.type === "entity.parse.failed") return res.status(400).json({ error: "The request body is not valid JSON.", code: "VALIDATION" });
  console.error(err);
  res.status(500).json({ error: "Internal error" });
});

// Bind to localhost by default so the dev server is not exposed to your network.
// Containers and hosted platforms set HOST=0.0.0.0 behind their own proxy.
if (!process.env.VERCEL) {
  getContainer()
    .then(() => {
      const server = app.listen(config.port, config.host, () => console.log(`[webcraft] running at http://${config.host}:${config.port}`));
      const stop = () => server.close(() => process.exit(0));
      process.on("SIGTERM", stop);
      process.on("SIGINT", stop);
    })
    .catch((err) => { console.error("[webcraft] startup failed:", err.message); process.exit(1); });
}

export default app;
