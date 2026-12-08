import { createHash, createHmac, timingSafeEqual } from "node:crypto";

interface AdminSessionClaims {
  sub: "admin";
  exp: number;
}

/** Single-account credential verification and signed session tokens. */
export class AdminAuthService {
  readonly email: string;

  constructor(
    email: string,
    private readonly password: string,
    private readonly sessionSecret: string,
    private readonly sessionLifetimeSeconds = 8 * 60 * 60
  ) {
    this.email = email.trim().toLowerCase();
    if (!this.email || !password) throw new Error("ADMIN_EMAIL and ADMIN_PASSWORD must be configured.");
    if (sessionSecret.length < 32) throw new Error("ADMIN_SESSION_SECRET must be at least 32 characters.");
  }

  authenticate(email: unknown, password: unknown, now = Date.now()): string | null {
    if (typeof email !== "string" || typeof password !== "string") return null;
    const emailMatches = this.constantTimeEqual(email.trim().toLowerCase(), this.email);
    const passwordMatches = this.constantTimeEqual(password, this.password);
    if (!emailMatches || !passwordMatches) return null;

    const claims: AdminSessionClaims = {
      sub: "admin",
      exp: Math.floor(now / 1000) + this.sessionLifetimeSeconds,
    };
    const payload = Buffer.from(JSON.stringify(claims)).toString("base64url");
    const signature = this.sign(payload);
    return `${payload}.${signature}`;
  }

  isValidSession(token: string | undefined, now = Date.now()): boolean {
    if (!token) return false;
    const [payload, signature, extra] = token.split(".");
    if (!payload || !signature || extra !== undefined) return false;
    if (!this.constantTimeEqual(signature, this.sign(payload))) return false;

    try {
      const claims = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as Partial<AdminSessionClaims>;
      return claims.sub === "admin" && typeof claims.exp === "number" && claims.exp > Math.floor(now / 1000);
    } catch {
      return false;
    }
  }

  private sign(payload: string): string {
    return createHmac("sha256", this.sessionSecret).update(payload).digest("base64url");
  }

  private constantTimeEqual(left: string, right: string): boolean {
    const leftHash = createHash("sha256").update(left).digest();
    const rightHash = createHash("sha256").update(right).digest();
    return timingSafeEqual(leftHash, rightHash);
  }
}
