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

  async createProject(session: Session, title: string, inputText: string, consentRecorded: boolean): Promise<RequirementsProject> {
    if (!consentRecorded) throw new ValidationError("Explicit consent is required before external AI processing.");
    if (title.trim().length < 2) throw new ValidationError("A project title is required.");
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

  async analyzeProject(session: Session, projectId: string): Promise<RequirementItem[]> {
    const project = await this.projectFor(session, projectId);
    const existing = await this.db.listRequirements(projectId);
    if (existing.length) return existing;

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
    if (/(\bmust\b|\bshall\b|\brequired\b|\bonly\b|\bprohibit|\brestrict)/.test(lower)) return RequirementType.CONSTRAINT;
    if (/(\bperformance\b|\bsecure\b|\bsecurity\b|\baccessible\b|\bavailability\b|\bspeed\b|\bfast\b|\bscalable\b|\breliable\b|\bprivacy\b|\buditor|\bcompliance\b|\brespons)/.test(lower)) return RequirementType.NON_FUNCTIONAL;
    return RequirementType.FUNCTIONAL;
  }

  private detectUncertainty(text: string): string[] {
    const lower = text.toLowerCase();
    const issues: string[] = [];
    if (/(\btbd\b|\btba\b|as soon as possible|soon|some|many|maybe|probably|appropriate|reasonable)/.test(lower)) issues.push("AMBIGUOUS");
    if (/\b(and|or)\b/.test(lower) && text.length > 160) issues.push("COMBINED_REQUIREMENT");
    return issues;
  }

  private rubricStoryPoints(text: string): number {
    let score = 1;
    const lower = text.toLowerCase();
    if (text.length > 180) score += 1;
    if (/integrate|api|database|payment|authentication|export|import|notification|search|security|permission/.test(lower)) score += 2;
    if (/tbd|unknown|maybe|maybe|unclear|ambiguous/.test(lower)) score += 1;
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

  private async flagRelationships(items: RequirementItem[]): Promise<RequirementItem[]> {
    const normalized = items.map((item) => this.normalize(item.description));
    for (let i = 0; i < items.length; i++) {
      const uncertainty = new Set(items[i].uncertainty);
      for (let j = i + 1; j < items.length; j++) {
        if (!normalized[i] || !normalized[j]) continue;
        const shared = normalized[i].split(" ").filter((word) => word.length > 5 && normalized[j].includes(word));
        if (shared.length >= 3) {
          uncertainty.add("POSSIBLE_DUPLICATE");
          const other = new Set(items[j].uncertainty);
          other.add("POSSIBLE_DUPLICATE");
          items[j] = await this.db.saveRequirement({ ...items[j], uncertainty: [...other], updatedAt: new Date() });
        }
      }
      if (uncertainty.size) items[i] = await this.db.saveRequirement({ ...items[i], uncertainty: [...uncertainty], updatedAt: new Date() });
    }
    return items;
  }

  async updateRequirement(session: Session, projectId: string, requirementId: string, patch: Partial<RequirementItem>): Promise<RequirementItem> {
    await this.projectFor(session, projectId);
    const item = await this.db.findRequirement(requirementId);
    if (!item || item.projectId !== projectId) throw new NotFoundError("Requirement was not found.");
    if (patch.status === RequirementStatus.APPROVED && item.uncertainty.length) {
      throw new ValidationError("Resolve flagged uncertainty, duplicate or conflict issues before approval.");
    }
    return this.db.saveRequirement({
      ...item,
      title: typeof patch.title === "string" ? patch.title : item.title,
      description: typeof patch.description === "string" ? patch.description : item.description,
      type: patch.type ?? item.type,
      status: patch.status ?? item.status,
      storyPoints: patch.storyPoints ?? item.storyPoints,
      storyPointReason: patch.storyPointReason ?? item.storyPointReason,
      uncertainty: patch.uncertainty ?? item.uncertainty,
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
    const escape = (value: unknown) => `"${String(value ?? "").replace(/"/g, '""')}"`;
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
