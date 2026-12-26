/**
 * ============================================================================
 * ROLE    : SafeHttpFetcher - server-side fetching of USER-SUPPLIED URLs
 * LAYER   : Infrastructure (security-critical)
 *
 * Ownership verification and site inspection make the server request
 * addresses chosen by users. Without care that is Server-Side Request Forgery
 * (SSRF): a user could point us at 127.0.0.1, a cloud metadata address or an
 * internal service. Defences, all applied here:
 *   - HTTPS only; redirects are followed manually (max 3) and re-checked.
 *   - The address is validated AT CONNECTION TIME inside a custom DNS `lookup`,
 *     so DNS rebinding cannot swap in a private address after a pre-check.
 *   - Private, loopback, link-local, CGNAT, multicast and reserved ranges are refused.
 *   - Hard timeout and a response size cap; only text content is returned.
 * ============================================================================
 */
import https from "node:https";
import dns from "node:dns";
import net from "node:net";

const blocked = new net.BlockList();
for (const [network, prefix] of [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12],
  ["192.0.0.0", 24], ["192.0.2.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["198.51.100.0", 24],
  ["203.0.113.0", 24], ["224.0.0.0", 4], ["240.0.0.0", 4],
] as Array<[string, number]>) blocked.addSubnet(network, prefix, "ipv4");
for (const [network, prefix] of [["::", 128], ["::1", 128], ["fc00::", 7], ["fe80::", 10], ["ff00::", 8], ["2001:db8::", 32]] as Array<[string, number]>) {
  blocked.addSubnet(network, prefix, "ipv6");
}

/** True when the address must never be contacted on behalf of a user. */
export function isBlockedAddress(address: string): boolean {
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(address); // IPv4-mapped IPv6
  const ip = mapped ? mapped[1] : address;
  const family = net.isIPv4(ip) ? "ipv4" : net.isIPv6(ip) ? "ipv6" : null;
  return family === null || blocked.check(ip, family);
}

export interface FetchedPage { status: number; body: string }

export interface TextFetcher {
  /** GET the URL and return its body, or null if it cannot be fetched safely. */
  fetchText(url: string): Promise<FetchedPage | null>;
}

export interface TxtResolver {
  resolveTxt(hostname: string): Promise<string[]>;
}

export class DnsTxtResolver implements TxtResolver {
  async resolveTxt(hostname: string): Promise<string[]> {
    try {
      return (await dns.promises.resolveTxt(hostname)).map((chunks) => chunks.join(""));
    } catch {
      return []; // NXDOMAIN, no TXT records, timeout...
    }
  }
}

const MAX_BYTES = 512 * 1024;
const TIMEOUT_MS = 8000;
const MAX_REDIRECTS = 3;

export class SafeHttpFetcher implements TextFetcher {
  async fetchText(url: string): Promise<FetchedPage | null> {
    let current = url;
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      let target: URL;
      try { target = new URL(current); } catch { return null; }
      if (target.protocol !== "https:" || target.username || target.password || (target.port && target.port !== "443")) return null;
      if (net.isIP(target.hostname)) return null; // IP literals are never needed for verification
      const result = await this.request(target).catch(() => null);
      if (!result) return null;
      if (result.status >= 300 && result.status < 400 && result.location) {
        try { current = new URL(result.location, target).toString(); } catch { return null; }
        continue;
      }
      return { status: result.status, body: result.body };
    }
    return null;
  }

  private request(target: URL): Promise<{ status: number; body: string; location?: string }> {
    return new Promise((resolve, reject) => {
      const request = https.request({
        protocol: "https:", hostname: target.hostname, port: 443, path: `${target.pathname}${target.search}`, method: "GET",
        headers: { "User-Agent": "WebCraftAI-SiteVerifier/1.0", Accept: "text/html,*/*;q=0.5" },
        timeout: TIMEOUT_MS,
        // Validate the resolved address at connection time (defeats DNS rebinding).
        lookup: (hostname, options, callback) => {
          dns.lookup(hostname, { ...options, all: true }, (error, addresses) => {
            if (error) return (callback as any)(error);
            const list = addresses as dns.LookupAddress[];
            if (!list.length || list.some((entry) => isBlockedAddress(entry.address))) {
              return (callback as any)(new Error("Address is not allowed."));
            }
            if ((options as dns.LookupOptions).all) return (callback as any)(null, list);
            return (callback as any)(null, list[0].address, list[0].family);
          });
        },
      }, (response) => {
        const status = response.statusCode ?? 0;
        const location = typeof response.headers.location === "string" ? response.headers.location : undefined;
        if (status >= 300 && status < 400) { response.resume(); return resolve({ status, body: "", location }); }
        const type = String(response.headers["content-type"] ?? "");
        if (type && !/text\/|application\/(xhtml|xml|json)/i.test(type)) { response.resume(); return resolve({ status, body: "" }); }
        const chunks: Buffer[] = [];
        let size = 0;
        response.on("data", (chunk: Buffer) => {
          size += chunk.length;
          if (size > MAX_BYTES) { request.destroy(); return resolve({ status, body: Buffer.concat(chunks).toString("utf8") }); }
          chunks.push(chunk);
        });
        response.on("end", () => resolve({ status, body: Buffer.concat(chunks).toString("utf8") }));
        response.on("error", reject);
      });
      request.on("timeout", () => request.destroy(new Error("Timed out.")));
      request.on("error", reject);
      request.end();
    });
  }
}
