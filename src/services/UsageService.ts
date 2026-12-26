import { DatabaseService } from "../persistence/DatabaseService";
import { Session, UsageSummary } from "../domain/models";
import { UserRole } from "../domain/enums";
import { QuotaExceededError } from "../domain/errors";

export interface UsageView extends UsageSummary {
  /** Lifetime credit allowance for standard users; null = unlimited. */
  creditLimit: number | null;
  creditsRemaining: number | null;
}

/** Credits and token accounting. One successful generation costs one credit. */
export class UsageService {
  /** @param creditLimit lifetime credits per standard user; 0 means unlimited. The administrator is never limited. */
  constructor(private readonly db: DatabaseService, private readonly creditLimit = 0) {}

  private limitFor(session: Session): number | null {
    return this.creditLimit > 0 && session.role !== UserRole.PLATFORM_ADMIN ? this.creditLimit : null;
  }

  async assertCanGenerate(session: Session): Promise<void> {
    const limit = this.limitFor(session);
    if (limit === null) return;
    const usage = await this.db.getUsageSummary(session.userId);
    if (usage.creditsUsed >= limit) throw new QuotaExceededError("You have used all of your generation credits.");
  }

  async record(session: Session, usage: { inputTokens: number; outputTokens: number; creditsUsed: number }): Promise<void> {
    await this.db.recordUsage(session.userId, usage.inputTokens, usage.outputTokens, usage.creditsUsed);
  }

  async summary(session: Session): Promise<UsageView> {
    const usage = await this.db.getUsageSummary(session.userId);
    const limit = this.limitFor(session);
    return { ...usage, creditLimit: limit, creditsRemaining: limit === null ? null : Math.max(0, limit - usage.creditsUsed) };
  }
}
