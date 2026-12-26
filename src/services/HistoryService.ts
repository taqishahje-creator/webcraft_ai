import { DatabaseService } from "../persistence/DatabaseService";
import { ComponentSpec, GenerationRecord, Session } from "../domain/models";
import { ForbiddenError, NotFoundError } from "../domain/errors";

/** A user's generation history: every prompt and the design it produced. */
export class HistoryService {
  constructor(private readonly db: DatabaseService) {}

  record(session: Session, input: { prompt: string; style?: string; specification: ComponentSpec; inputTokens: number; outputTokens: number; creditsUsed: number }): Promise<GenerationRecord> {
    return this.db.saveGeneration({
      userId: session.userId,
      prompt: input.prompt.slice(0, 2000),
      style: input.style?.slice(0, 200),
      componentType: input.specification.type,
      specification: input.specification,
      inputTokens: input.inputTokens,
      outputTokens: input.outputTokens,
      creditsUsed: input.creditsUsed,
      createdAt: new Date(),
    });
  }

  list(session: Session, limit = 30, offset = 0): Promise<GenerationRecord[]> {
    const safeLimit = Number.isInteger(limit) ? Math.min(Math.max(limit, 1), 100) : 30;
    const safeOffset = Number.isInteger(offset) ? Math.max(offset, 0) : 0;
    return this.db.listGenerations(session.userId, safeLimit, safeOffset);
  }

  async get(session: Session, id: string): Promise<GenerationRecord> {
    const record = await this.db.findGeneration(id);
    if (!record) throw new NotFoundError("History entry not found.");
    if (record.userId !== session.userId) throw new ForbiddenError("This history entry belongs to another user.");
    return record;
  }

  async delete(session: Session, id: string): Promise<void> {
    if (!await this.db.deleteGeneration(id, session.userId)) throw new NotFoundError("History entry not found.");
  }
}
