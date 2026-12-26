import { createHash, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

const SCRYPT_PREFIX = "scrypt";
const SCRYPT_N = 16384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;

/**
 * Credential check for the single platform administrator.
 *
 * ADMIN_PASSWORD may be a plain value (fine for local development) or a scrypt
 * hash produced by `npm run hash-password -- "<password>"` (recommended for any
 * deployment, so the plain password never sits in environment settings).
 * Session handling lives in SessionService; this class only answers
 * "are these the administrator's credentials?".
 */
export class AdminAuthService {
  readonly email: string;

  constructor(email: string, private readonly password: string) {
    this.email = email.trim().toLowerCase();
    if (!this.email || !password) throw new Error("ADMIN_EMAIL and ADMIN_PASSWORD must be configured.");
  }

  /** Create a storable hash: scrypt$N$r$p$salt$hash (base64url parts). */
  static hashPassword(plain: string): string {
    const salt = randomBytes(16);
    const hash = scryptSync(plain, salt, 64, { N: SCRYPT_N, r: SCRYPT_R, p: SCRYPT_P });
    return [SCRYPT_PREFIX, SCRYPT_N, SCRYPT_R, SCRYPT_P, salt.toString("base64url"), hash.toString("base64url")].join("$");
  }

  verifyCredentials(email: unknown, password: unknown): boolean {
    if (typeof email !== "string" || typeof password !== "string") return false;
    // Evaluate both checks every time so timing does not reveal which one failed.
    const emailMatches = this.constantTimeEqual(email.trim().toLowerCase(), this.email);
    const passwordMatches = this.passwordMatches(password);
    return emailMatches && passwordMatches;
  }

  private passwordMatches(candidate: string): boolean {
    const parts = this.password.split("$");
    if (parts.length === 6 && parts[0] === SCRYPT_PREFIX) {
      try {
        const [, n, r, p, salt, hash] = parts;
        const expected = Buffer.from(hash, "base64url");
        const actual = scryptSync(candidate, Buffer.from(salt, "base64url"), expected.length, { N: Number(n), r: Number(r), p: Number(p) });
        return actual.length === expected.length && timingSafeEqual(actual, expected);
      } catch {
        return false;
      }
    }
    return this.constantTimeEqual(candidate, this.password);
  }

  private constantTimeEqual(left: string, right: string): boolean {
    const leftHash = createHash("sha256").update(left).digest();
    const rightHash = createHash("sha256").update(right).digest();
    return timingSafeEqual(leftHash, rightHash);
  }
}
