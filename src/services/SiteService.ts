/**
 * ============================================================================
 * ROLE    : SiteService - link a website, prove ownership, deploy designs onto it
 * LAYER   : Application Services
 *
 * FLOW  add domain -> publish a proof (DNS TXT or <meta> tag) -> verify
 *       -> describe where a saved design goes -> paste ONE script tag on the site.
 * The script (public/loader.js) asks this server which designs belong on the
 * current page and mounts each in a sandboxed iframe at the chosen spot. Designs
 * are only ever served to the verified domain (CORS + frame-ancestors).
 * ============================================================================
 */
import { randomBytes } from "node:crypto";
import net from "node:net";
import { DatabaseService } from "../persistence/DatabaseService";
import { Deployment, Session, Site } from "../domain/models";
import { ForbiddenError, NotFoundError, ValidationError } from "../domain/errors";
import { isLocalSiteDomain } from "../domain/siteDomain";
import { PreviewService } from "./PreviewService";
import { TextFetcher, TxtResolver } from "./SafeHttpFetcher";
import { isSafePathPattern, outlineHtml, pathMatches, PlacementService } from "./PlacementService";

const MAX_SITES_PER_USER = 5;
const MAX_DEPLOYMENTS_PER_SITE = 20;

export interface VerificationResult { verified: boolean; site: Site; method?: "DNS" | "META" | "LOCAL"; message: string }

export interface PublicDeployment { id: string; name: string; selectors: string[]; position: string }

/**
 * Parse "https://WWW.Example.com:443/path" or "example.com" into a bare, validated hostname.
 * With `allowLocal`, sites on the developer's own computer ("localhost:5173", "127.0.0.1:3000")
 * are accepted too and keep their port, because the browser's Origin includes it.
 */
export function normalizeDomain(input: unknown, allowLocal = false): string {
  if (typeof input !== "string") throw new ValidationError("Enter your website's domain, for example example.com.");
  let host = input.trim().toLowerCase();
  if (!host || host.length > 253) throw new ValidationError("Enter your website's domain, for example example.com.");
  let parsed: URL;
  try { parsed = new URL(/^[a-z]+:\/\//.test(host) ? host : `https://${host}`); }
  catch { throw new ValidationError("That does not look like a valid domain."); }
  if (allowLocal && isLocalSiteDomain(parsed.host)) return parsed.host;
  host = parsed.hostname;
  host = host.replace(/^www\./, "").replace(/\.$/, "");
  if (net.isIP(host) || host.startsWith("[")) throw new ValidationError("Use a domain name, not an IP address.");
  if (!/^(?=.{3,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(host) && !/^(?=.{3,253}$)([a-z0-9-]+\.)+xn--[a-z0-9-]+$/.test(host)) {
    throw new ValidationError("That does not look like a valid public domain.");
  }
  if (/\.(local|localhost|internal|lan|home|corp|test|invalid|example)$/.test(host)) throw new ValidationError("Use a public domain you own.");
  return host;
}

export class SiteService {
  constructor(
    private readonly db: DatabaseService,
    private readonly placement: PlacementService,
    private readonly preview: PreviewService,
    private readonly fetcher: TextFetcher,
    private readonly dns: TxtResolver,
    private readonly allowLocalSites = false
  ) {}

  // ---------------------------- owner operations ----------------------------

  async addSite(session: Session, domainInput: unknown): Promise<Site> {
    const domain = normalizeDomain(domainInput, this.allowLocalSites);
    const local = isLocalSiteDomain(domain);
    if ((await this.db.listSites(session.userId)).length >= MAX_SITES_PER_USER) {
      throw new ValidationError(`You can link up to ${MAX_SITES_PER_USER} websites.`);
    }
    if (local) {
      // Nobody can own "localhost", so there is nothing to prove: it is verified at once, per account.
      if ((await this.db.listSites(session.userId)).some((site) => site.domain === domain)) throw new ValidationError("You already linked this local address.");
    } else if (await this.db.findSiteByDomain(domain)) {
      throw new ValidationError("This website is already linked to an account.");
    }
    const now = new Date();
    return this.db.saveSite({
      ownerId: session.userId, domain,
      siteKey: `wc_${randomBytes(12).toString("base64url")}`,
      verificationToken: randomBytes(18).toString("hex"),
      ...(local ? { verifiedAt: now, verifiedVia: "LOCAL" as const } : {}),
      createdAt: now,
    });
  }

  listSites(session: Session): Promise<Site[]> { return this.db.listSites(session.userId); }

  private async ownedSite(session: Session, id: string): Promise<Site> {
    const site = await this.db.findSite(id);
    if (!site) throw new NotFoundError("Website not found.");
    if (site.ownerId !== session.userId) throw new ForbiddenError("You do not own this website.");
    return site;
  }

  getSite(session: Session, id: string): Promise<Site> { return this.ownedSite(session, id); }

  async removeSite(session: Session, id: string): Promise<void> {
    await this.ownedSite(session, id);
    await this.db.deleteSite(id);
  }

  /** Check both proof methods. DNS is tried first, then the <meta> tag on the home page. */
  async verify(session: Session, id: string): Promise<VerificationResult> {
    const site = await this.ownedSite(session, id);
    if (site.verifiedAt) return { verified: true, site, method: site.verifiedVia, message: "This website is already verified." };

    const expectedTxt = `webcraft-verification=${site.verificationToken}`;
    const txt = await this.dns.resolveTxt(`_webcraft.${site.domain}`);
    if (txt.some((record) => record.trim() === expectedTxt)) return this.markVerified(site, "DNS");

    for (const host of [site.domain, `www.${site.domain}`]) {
      const page = await this.fetcher.fetchText(`https://${host}/`);
      if (page && this.hasMetaProof(page.body, site.verificationToken)) return this.markVerified(site, "META");
    }
    return {
      verified: false, site,
      message: "We could not find the proof yet. DNS changes can take a few minutes; the meta tag must be on the home page. Try again shortly.",
    };
  }

  private hasMetaProof(html: string, token: string): boolean {
    const metas = html.match(/<meta\b[^>]*>/gi) ?? [];
    return metas.some((tag) => /name\s*=\s*["']webcraft-site-verification["']/i.test(tag) && new RegExp(`content\\s*=\\s*["']${token}["']`, "i").test(tag));
  }

  private async markVerified(site: Site, method: "DNS" | "META"): Promise<VerificationResult> {
    const saved = await this.db.saveSite({ ...site, verifiedAt: new Date(), verifiedVia: method });
    return { verified: true, site: saved, method, message: `Verified through ${method === "DNS" ? "the DNS TXT record" : "the meta tag"}.` };
  }

  /** Look for the loader snippet on the live home page so the owner knows it is installed. */
  async checkInstall(session: Session, id: string): Promise<{ installed: boolean; message: string }> {
    const site = await this.ownedSite(session, id);
    if (!site.verifiedAt) throw new ForbiddenError("Verify this website first.");
    if (isLocalSiteDomain(site.domain)) {
      throw new ValidationError("Sites on your own computer cannot be checked from the server. Open your page in the browser: the design should appear where you placed it.");
    }
    for (const host of [site.domain, `www.${site.domain}`]) {
      const page = await this.fetcher.fetchText(`https://${host}/`);
      if (!page) continue;
      if (page.body.includes(site.siteKey) && /loader\.js/i.test(page.body)) {
        return { installed: true, message: `The snippet was found on https://${host}/.` };
      }
    }
    return {
      installed: false,
      message: "The snippet was not found on your home page yet. Paste it just before </body>, publish your site, then check again. (It must be in the page HTML itself; a tag manager that injects it later is not detected here.)",
    };
  }

  /** The one line of code the owner pastes into their website. */
  snippet(site: Site, appBaseUrl: string): string {
    return `<script async src="${appBaseUrl.replace(/\/$/, "")}/loader.js" data-site="${site.siteKey}"></script>`;
  }

  // ----------------------------- deployments -----------------------------

  async listDeployments(session: Session, siteId: string): Promise<Deployment[]> {
    await this.ownedSite(session, siteId);
    return this.db.listDeployments(siteId);
  }

  async createDeployment(session: Session, siteId: string, input: {
    templateId?: unknown; description?: unknown; name?: unknown; selectors?: unknown; position?: unknown; pathPattern?: unknown;
  }): Promise<Deployment & { placementSource: string }> {
    const site = await this.ownedSite(session, siteId);
    if (!site.verifiedAt) throw new ForbiddenError("Verify this website before deploying designs to it.");
    if ((await this.db.listDeployments(siteId)).length >= MAX_DEPLOYMENTS_PER_SITE) throw new ValidationError(`A website can have up to ${MAX_DEPLOYMENTS_PER_SITE} deployments.`);
    if (typeof input.templateId !== "string") throw new ValidationError("Choose a saved design to deploy.");
    const template = await this.db.findTemplate(input.templateId);
    if (!template || template.ownerId !== session.userId) throw new NotFoundError("Design not found.");

    const description = typeof input.description === "string" ? input.description.trim() : "";
    const pathPattern = input.pathPattern === undefined || input.pathPattern === "" ? "*" : input.pathPattern;
    if (!isSafePathPattern(pathPattern)) throw new ValidationError("Page path must be * , /path or /prefix/*.");

    let resolved;
    if (input.selectors !== undefined) {
      resolved = PlacementService.validateManual({ selectors: input.selectors, position: input.position, pathPattern });
    } else {
      const outline = await this.outlineFor(site);
      resolved = await this.placement.resolve(description, outline);
    }
    const now = new Date();
    const deployment = await this.db.saveDeployment({
      siteId, templateId: template.id,
      name: (typeof input.name === "string" && input.name.trim() ? input.name.trim() : template.title).slice(0, 120),
      placement: { description: description.slice(0, 500), selectors: resolved.selectors, position: resolved.position, pathPattern },
      enabled: true, createdAt: now, updatedAt: now,
    });
    return { ...deployment, placementSource: resolved.source };
  }

  async updateDeployment(session: Session, deploymentId: string, input: {
    enabled?: unknown; name?: unknown; selectors?: unknown; position?: unknown; pathPattern?: unknown;
  }): Promise<Deployment> {
    const deployment = await this.db.findDeployment(deploymentId);
    if (!deployment) throw new NotFoundError("Deployment not found.");
    await this.ownedSite(session, deployment.siteId);
    const placement = { ...deployment.placement };
    if (input.selectors !== undefined || input.position !== undefined || input.pathPattern !== undefined) {
      const manual = PlacementService.validateManual({
        selectors: input.selectors ?? placement.selectors, position: input.position ?? placement.position, pathPattern: input.pathPattern ?? placement.pathPattern,
      });
      placement.selectors = manual.selectors; placement.position = manual.position; placement.pathPattern = manual.pathPattern;
    }
    return this.db.saveDeployment({
      ...deployment, placement,
      enabled: typeof input.enabled === "boolean" ? input.enabled : deployment.enabled,
      name: typeof input.name === "string" && input.name.trim() ? input.name.trim().slice(0, 120) : deployment.name,
      updatedAt: new Date(),
    });
  }

  async deleteDeployment(session: Session, deploymentId: string): Promise<void> {
    const deployment = await this.db.findDeployment(deploymentId);
    if (!deployment) throw new NotFoundError("Deployment not found.");
    await this.ownedSite(session, deployment.siteId);
    await this.db.deleteDeployment(deploymentId);
  }

  private async outlineFor(site: Site): Promise<string | undefined> {
    if (isLocalSiteDomain(site.domain)) return undefined; // the server cannot reach the developer's computer
    try {
      const page = await this.fetcher.fetchText(`https://${site.domain}/`) ?? await this.fetcher.fetchText(`https://www.${site.domain}/`);
      return page?.body ? outlineHtml(page.body) || undefined : undefined;
    } catch { return undefined; }
  }

  // ----------------------- public (visitor-facing) -----------------------

  /** Origins that may load a site's designs: its apex domain and the www host. */
  static allowedOrigins(site: Site): string[] {
    if (isLocalSiteDomain(site.domain)) return [`http://${site.domain}`, `https://${site.domain}`];
    return [`https://${site.domain}`, `https://www.${site.domain}`];
  }

  /**
   * Config for the loader. The request's Origin must be the verified domain;
   * anything else gets nothing, so a stranger cannot read the owner's placements.
   */
  async publicConfig(siteKey: unknown, origin: string | null | undefined, path: unknown): Promise<{ origin: string; deployments: PublicDeployment[] }> {
    if (typeof siteKey !== "string" || !/^wc_[A-Za-z0-9_-]{8,40}$/.test(siteKey)) throw new NotFoundError("Unknown site.");
    const site = await this.db.findSiteByKey(siteKey);
    if (!site || !site.verifiedAt) throw new NotFoundError("Unknown site.");
    if (!origin || !SiteService.allowedOrigins(site).includes(origin)) throw new ForbiddenError("This site key is not valid for this origin.");
    const pagePath = typeof path === "string" && path.startsWith("/") ? path.slice(0, 300) : "/";
    const deployments = (await this.db.listDeployments(site.id))
      .filter((deployment) => deployment.enabled && pathMatches(deployment.placement.pathPattern, pagePath))
      .map((deployment) => ({ id: deployment.id, name: deployment.name, selectors: deployment.placement.selectors, position: deployment.placement.position }));
    return { origin, deployments };
  }

  /** HTML for the iframe, plus the origins allowed to frame it. */
  async embedForDeployment(deploymentId: string): Promise<{ html: string; frameAncestors: string[] }> {
    const deployment = await this.db.findDeployment(deploymentId);
    if (!deployment || !deployment.enabled) throw new NotFoundError("Design not found.");
    const site = await this.db.findSite(deployment.siteId);
    const template = await this.db.findTemplate(deployment.templateId);
    if (!site || !site.verifiedAt || !template) throw new NotFoundError("Design not found.");
    const { html } = this.preview.createPreview(template.specification);
    const reporter = `<script>(function(){var id=${JSON.stringify(deployment.id)};function post(){var h=Math.ceil(document.documentElement.scrollHeight);parent.postMessage({type:"webcraft:height",id:id,height:h},"*")}if(window.ResizeObserver)new ResizeObserver(post).observe(document.documentElement);window.addEventListener("load",post);post()})()</script>`;
    const at = html.lastIndexOf("</body>");
    return { html: at >= 0 ? `${html.slice(0, at)}${reporter}${html.slice(at)}` : html + reporter, frameAncestors: SiteService.allowedOrigins(site) };
  }
}
