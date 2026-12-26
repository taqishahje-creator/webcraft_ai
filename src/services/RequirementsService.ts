import { RequirementStatus, RequirementType } from "../domain/enums";
import { RequirementItem, RequirementsProject, Session } from "../domain/models";
import { ForbiddenError, NotFoundError, ValidationError } from "../domain/errors";
import { DatabaseService } from "../persistence/DatabaseService";
import { AuthService } from "./AuthService";

/** Baseline, explainable requirements and story-point workflow (no trained model). */
export class RequirementsService {
  constructor(private readonly db: DatabaseService, private readonly auth: AuthService) {}

  private async projectFor(session: Session, projectId: string): Promise<RequirementsProject> {
    const project = await this.db.findRequirementsProject(projectId);
    if (!project) throw new NotFoundError("Requirements project was not found.");
    if (project.ownerId !== session.userId) throw new ForbiddenError("You do not own this requirements project.");
    return project;
  }

  async createProject(session: Session, title: unknown, inputText: unknown, consentRecorded: boolean): Promise<RequirementsProject> {
    if (!consentRecorded) throw new ValidationError("Explicit consent is required before external AI processing.");
    if (typeof title !== "string" || title.trim().length < 2 || title.length > 200) throw new ValidationError("A project title (2 to 200 characters) is required.");
    if (typeof inputText !== "string") throw new ValidationError("Requirements text is required.");
    if (inputText.trim().length < 20) throw new ValidationError("Requirements text must contain at least 20 characters.");
    if (inputText.length > 100_000) throw new ValidationError("Pasted requirements must not exceed 100,000 characters.");
    return this.db.saveRequirementsProject({
      ownerId: session.userId,
      title: title.trim(),
      inputText: inputText.trim(),
      consentRecorded: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
  }

  async listProjects(session: Session): Promise<RequirementsProject[]> {
    return this.db.listRequirementsProjects(session.userId);
  }

  /** Add extracted file text to a project's source text (bounded, so one project cannot grow without limit). */
  async appendSources(session: Session, projectId: string, files: Array<{ fileName: string; text: string }>): Promise<void> {
    const project = await this.projectFor(session, projectId);
    const separator = project.inputText.trim() ? "\n\n" : "";
    const addition = files.map((file) => `SOURCE FILE: ${file.fileName}\n${file.text}`).join("\n\n");
    const combined = `${project.inputText}${separator}${addition}`;
    if (combined.length > 400_000) throw new ValidationError("The project's source text would exceed 400,000 characters.");
    await this.db.saveRequirementsProject({ ...project, inputText: combined, updatedAt: new Date() });
  }

  /** Read-only view: the project plus its requirements. Never triggers analysis. */
  async getProjectDetail(session: Session, projectId: string): Promise<{ project: RequirementsProject; requirements: RequirementItem[] }> {
    const project = await this.projectFor(session, projectId);
    return { project, requirements: await this.db.listRequirements(projectId) };
  }

  /**
   * Split the source text into requirement drafts. Existing results are returned as-is
   * (they may carry human reviews) unless `reanalyze` is set, which replaces them.
   */
  async analyzeProject(session: Session, projectId: string, reanalyze = false): Promise<RequirementItem[]> {
    const project = await this.projectFor(session, projectId);
    const existing = await this.db.listRequirements(projectId);
    if (existing.length && !reanalyze) return existing;
    for (const item of existing) await this.db.deleteRequirement(item.id);

    const chunks = project.inputText
      .split(/(?:\r?\n|(?<=[.!?])\s+)/)
      .map((text) => text.trim())
      .filter((text) => text.length >= 12);
    const items: RequirementItem[] = [];
    for (const [index, chunk] of chunks.slice(0, 500).entries()) {
      const type = this.classify(chunk);
      const uncertainty = this.detectUncertainty(chunk);
      const now = new Date();
      const item = await this.db.saveRequirement({
        projectId,
        title: chunk.length > 80 ? `${chunk.slice(0, 77)}...` : chunk,
        description: chunk,
        type,
        status: RequirementStatus.DRAFT,
        confidence: uncertainty.length ? 0.55 : 0.82,
        uncertainty,
        sources: [{ excerpt: chunk }],
        storyPoints: this.rubricStoryPoints(chunk),
        storyPointReason: this.rubricReason(chunk),
        createdAt: now,
        updatedAt: now,
      });
      items.push(item);
      if (index === 499) break;
    }
    return this.flagRelationships(items);
  }

  private classify(text: string): RequirementType {
    const lower = text.toLowerCase();
    if (/(\bmust not\b|\bshall not\b|\bonly\b|\bprohibit|\brestrict|\blimited to\b|\bno more than\b|\bat most\b|\bwithin budget\b|\bdeadline\b|\bcompatible with\b)/.test(lower)) return RequirementType.CONSTRAINT;
    if (/(\bperformance\b|\bsecure\b|\bsecurity\b|\baccessib|\bavailability\b|\buptime\b|\bspeed\b|\bfast\b|\bscalab|\breliab|\bprivacy\b|\baudit|\bcompliance\b|\brespons|\busab|\bmaintainab|\bwithin \d+ ?(ms|seconds?|s)\b)/.test(lower)) return RequirementType.NON_FUNCTIONAL;
    return RequirementType.FUNCTIONAL;
  }

  private detectUncertainty(text: string): string[] {
    const lower = text.toLowerCase();
    const issues: string[] = [];
    if (/(\btbd\b|\btba\b|as soon as possible|\bsoon\b|\bsome\b|\bmany\b|\bmaybe\b|\bprobably\b|\bappropriate\b|\breasonable\b|\betc\b|user[- ]friendly|\bintuitive\b)/.test(lower)) issues.push("AMBIGUOUS");
    if (/\b(and|or)\b/.test(lower) && text.length > 160) issues.push("COMBINED_REQUIREMENT");
    return issues;
  }

  private rubricStoryPoints(text: string): number {
    let score = 1;
    const lower = text.toLowerCase();
    if (text.length > 180) score += 1;
    if (/integrate|api|database|payment|authentication|export|import|notification|search|security|permission/.test(lower)) score += 2;
    if (/tbd|unknown|maybe|unclear|ambiguous/.test(lower)) score += 1;
    if (/test|validation|audit|compliance|privacy/.test(lower)) score += 1;
    if (score <= 1) return 1;
    if (score === 2) return 2;
    if (score === 3) return 3;
    if (score <= 5) return 5;
    if (score <= 7) return 8;
    return 13;
  }

  private rubricReason(text: string): string {
    const factors: string[] = ["relative scope/complexity"];
    const lower = text.toLowerCase();
    if (/integrate|api|database|payment|authentication|export|import|notification|search|security|permission/.test(lower)) factors.push("dependencies/integration");
    if (/tbd|unknown|unclear|ambiguous/.test(lower)) factors.push("uncertainty");
    if (/test|validation|audit|compliance|privacy/.test(lower)) factors.push("testing/validation");
    return `Baseline rubric: ${factors.join(", ")}. Requires human review.`;
  }

  private normalize(text: string): string {
    return text.toLowerCase().replace(/[^a-z0-9\u0600-\u06ff]+/g, " ").trim();
  }

  /** Mark near-duplicates in memory first, then save each changed item exactly once. */
  private async flagRelationships(items: RequirementItem[]): Promise<RequirementItem[]> {
    const words = items.map((item) => this.normalize(item.description).split(" ").filter((word) => word.length > 5));
    const flagged = new Set<number>();
    for (let i = 0; i < items.length; i++) {
      const wordsI = new Set(words[i]);
      for (let j = i + 1; j < items.length; j++) {
        let shared = 0;
        for (const word of words[j]) if (wordsI.has(word) && ++shared >= 3) break;
        if (shared >= 3) { flagged.add(i); flagged.add(j); }
      }
    }
    for (const index of flagged) {
      if (items[index].uncertainty.includes("POSSIBLE_DUPLICATE")) continue;
      items[index] = await this.db.saveRequirement({ ...items[index], uncertainty: [...items[index].uncertainty, "POSSIBLE_DUPLICATE"], updatedAt: new Date() });
    }
    return items;
  }

  async updateRequirement(session: Session, projectId: string, requirementId: string, patch: Record<string, unknown>): Promise<RequirementItem> {
    await this.projectFor(session, projectId);
    const item = await this.db.findRequirement(requirementId);
    if (!item || item.projectId !== projectId) throw new NotFoundError("Requirement was not found.");

    const text = (value: unknown, field: string, max: number): string | undefined => {
      if (value === undefined) return undefined;
      if (typeof value !== "string" || !value.trim() || value.length > max) throw new ValidationError(`${field} must be 1 to ${max} characters.`);
      return value.trim();
    };
    const oneOf = <T extends string>(value: unknown, allowed: T[], field: string): T | undefined => {
      if (value === undefined) return undefined;
      if (!allowed.includes(value as T)) throw new ValidationError(`${field} must be one of: ${allowed.join(", ")}.`);
      return value as T;
    };
    const status = oneOf(patch.status, Object.values(RequirementStatus), "status");
    const type = oneOf(patch.type, Object.values(RequirementType), "type");
    const points = patch.storyPoints === undefined ? undefined : Number(patch.storyPoints);
    if (points !== undefined && ![1, 2, 3, 5, 8, 13].includes(points)) throw new ValidationError("storyPoints must be 1, 2, 3, 5, 8 or 13.");
    let uncertainty = item.uncertainty;
    if (patch.uncertainty !== undefined) {
      if (!Array.isArray(patch.uncertainty) || !patch.uncertainty.every((flag) => typeof flag === "string" && flag.length <= 40) || patch.uncertainty.length > 10) {
        throw new ValidationError("uncertainty must be a list of short flags.");
      }
      uncertainty = patch.uncertainty as string[];
    }
    if (status === RequirementStatus.APPROVED && uncertainty.length) {
      throw new ValidationError("Resolve flagged uncertainty, duplicate or conflict issues before approval.");
    }
    return this.db.saveRequirement({
      ...item,
      title: text(patch.title, "title", 300) ?? item.title,
      description: text(patch.description, "description", 5000) ?? item.description,
      type: type ?? item.type,
      status: status ?? item.status,
      storyPoints: points ?? item.storyPoints,
      storyPointReason: text(patch.storyPointReason, "storyPointReason", 500) ?? item.storyPointReason,
      uncertainty,
      updatedAt: new Date(),
    });
  }

  async deleteProject(session: Session, projectId: string): Promise<void> {
    await this.projectFor(session, projectId);
    await this.db.deleteRequirementsProject(projectId);
  }

  async csv(session: Session, projectId: string): Promise<string> {
    await this.projectFor(session, projectId);
    const project = await this.db.findRequirementsProject(projectId);
    const items = await this.db.listRequirements(projectId);
    // Cells starting with = + - @ (or tab/CR) are executed as formulas by spreadsheet apps; prefix a quote to neutralise them.
    const escape = (value: unknown) => {
      let text = String(value ?? "");
      if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
      return `"${text.replace(/"/g, '""')}"`;
    };
    const rows = [
      ["project","id","title","description","type","status","confidence","uncertainty","story_points","story_point_reason","sources"],
      ...items.map((item) => [
        project?.title ?? "", item.id, item.title, item.description, item.type, item.status,
        item.confidence, item.uncertainty.join("; "), item.storyPoints ?? "", item.storyPointReason ?? "",
        item.sources.map((source) => `${source.fileName ?? ""}:${source.filePage ?? ""}:${source.excerpt}`).join(" | "),
      ]),
    ];
    return rows.map((row) => row.map(escape).join(",")).join("\r\n");
  }
}
