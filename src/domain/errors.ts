/**
 * ============================================================================
 * LAYER   : Domain Model
 * PURPOSE : Domain-specific exceptions.
 *
 * WHY: Infrastructure code (Gemini SDK, database driver) throws vendor-specific
 * errors. Adapters/Repositories translate those into the types below so the
 * rest of the system (and API routes) never depend on vendor error shapes.
 * Each error carries a stable `code` that the API layer maps to an HTTP status.
 * ============================================================================
 */

/** Base class: every error raised on purpose by Web-Craft extends this. */
export class DomainError extends Error {
  constructor(message: string, public readonly code: string) {
    super(message);
    // new.target.name gives the concrete subclass name (useful in logs).
    this.name = new.target.name;
  }
}

/** Input (prompt, template, spec) failed a business/schema rule. -> HTTP 400 */
export class ValidationError extends DomainError { constructor(m: string) { super(m, "VALIDATION"); } }
/** The AI vendor call failed (network, quota, empty answer...). Thrown by the Adapter. -> HTTP 502 */
export class AIProviderError extends DomainError { constructor(m: string) { super(m, "AI_PROVIDER"); } }
/** The model answered, but not with usable JSON. Thrown by ResponseParser. -> HTTP 502 */
export class ParseError extends DomainError { constructor(m: string) { super(m, "PARSE"); } }
/** Requested entity does not exist. -> HTTP 404 */
export class NotFoundError extends DomainError { constructor(m: string) { super(m, "NOT_FOUND"); } }
/** Caller is not logged in. -> HTTP 401 */
export class UnauthorizedError extends DomainError { constructor(m: string) { super(m, "UNAUTHORIZED"); } }
/** Caller is logged in but not allowed to do this. -> HTTP 403 */
export class ForbiddenError extends DomainError { constructor(m: string) { super(m, "FORBIDDEN"); } }
/** A real external service is not configured or unavailable. -> HTTP 503 */
export class ServiceUnavailableError extends DomainError { constructor(m: string) { super(m, "SERVICE_UNAVAILABLE"); } }
/** The caller used up their allowance (generation credits). -> HTTP 402 */
export class QuotaExceededError extends DomainError { constructor(m: string) { super(m, "QUOTA_EXCEEDED"); } }
/** Too many requests in a time window. -> HTTP 429 */
export class RateLimitError extends DomainError { constructor(m: string) { super(m, "RATE_LIMIT"); } }
