/**
 * ============================================================================
 * ROLE    : DesignKnowledgeService - retrieval-augmented generation (RAG) store
 * LAYER   : Application Services
 *
 * Teaches the model without training it:
 *   1. SEED    curated examples (designLibrary.ts) are embedded once and stored
 *              in the vector database (re-embedded only when their text, or the
 *              embedding model, changes).
 *   2. INDEX   every design a user saves is embedded too, so their own taste
 *              influences their future generations (never anyone else's).
 *   3. RETRIEVE for a new prompt, embed the request, find the nearest designs of
 *              the SAME component type and hand them to the prompt as references.
 *
 * Retrieval is best-effort: any failure returns no references and generation
 * continues with the base prompt.
 * ============================================================================
 */
import { createHash } from "node:crypto";
import { DatabaseService } from "../persistence/DatabaseService";
import { EmbeddingProvider } from "../ai/EmbeddingProvider";
import { DesignReference, ReferenceQuery, ReferenceRetriever } from "../ai/ReferenceRetriever";
import { DESIGN_EXAMPLES, DesignExample } from "../ai/designLibrary";
import { ComponentSpec, Template } from "../domain/models";
import { ComponentType } from "../domain/enums";

const sha256 = (text: string) => createHash("sha256").update(text).digest("hex");

/** Collect the readable text of a spec (headings, copy, labels) for embedding. */
export function describeSpec(spec: ComponentSpec, maxLength = 900): string {
  const parts: string[] = [];
  const visit = (value: unknown, depth: number) => {
    if (parts.join(" ").length > maxLength || depth > 4) return;
    if (typeof value === "string") { if (value.length > 1 && !/^(https?:|#|\/)/.test(value)) parts.push(value); }
    else if (Array.isArray(value)) value.slice(0, 8).forEach((item) => visit(item, depth + 1));
    else if (value && typeof value === "object") Object.values(value).forEach((item) => visit(item, depth + 1));
  };
  visit(spec.properties, 0);
  return parts.join(" ").slice(0, maxLength);
}

export class DesignKnowledgeService implements ReferenceRetriever {
  private seeding: Promise<void> | null = null;

  constructor(
    private readonly db: DatabaseService,
    private readonly embedder: EmbeddingProvider,
    private readonly examples: DesignExample[] = DESIGN_EXAMPLES
  ) {}

  private exampleText(example: DesignExample): string {
    return `${example.title}. ${example.componentType}. ${example.tags.join(", ")}. ${example.description}`;
  }

  private hashOf(text: string): string { return sha256(`${this.embedder.name}\n${text}`); }

  /** Embed any library entries that are new or changed. Safe to call repeatedly and concurrently. */
  ensureSeeded(): Promise<void> {
    this.seeding ??= this.seed().catch((error) => {
      this.seeding = null; // allow a later retry (for example after a transient API error)
      throw error;
    });
    return this.seeding;
  }

  private async seed(): Promise<void> {
    const existing = await this.db.listEmbeddingHashes("EXAMPLE");
    const stale = this.examples.filter((example) => existing.get(example.id) !== this.hashOf(this.exampleText(example)));
    if (stale.length) {
      const vectors = await this.embedder.embed(stale.map((example) => this.exampleText(example)), "DOCUMENT");
      for (const [index, example] of stale.entries()) {
        const content = this.exampleText(example);
        await this.db.upsertEmbedding({
          kind: "EXAMPLE", refId: example.id, ownerId: null, content, contentHash: this.hashOf(content),
          model: this.embedder.name, vector: vectors[index],
          payload: { title: example.title, description: example.description, componentType: example.componentType, specification: example.specification },
        });
      }
      console.log(`[webcraft] embedded ${stale.length} design example(s) with ${this.embedder.name}`);
    }
    const known = new Set(this.examples.map((example) => example.id));
    for (const refId of existing.keys()) if (!known.has(refId)) await this.db.deleteEmbedding("EXAMPLE", refId);
  }

  async retrieve(query: ReferenceQuery, limit = query.type === ComponentType.PAGE ? 3 : 2): Promise<DesignReference[]> {
    try {
      await this.ensureSeeded();
      const text = [query.prompt, query.style ?? "", query.type].filter(Boolean).join(". ");
      const [vector] = await this.embedder.embed([text], "QUERY");
      const matches = await this.db.searchEmbeddings(vector, {
        kinds: ["EXAMPLE", "TEMPLATE"], model: this.embedder.name, userId: query.userId, limit: 20,
      });
      const references: DesignReference[] = [];
      for (const match of matches) {
        const payload = match.payload as { title?: string; description?: string; componentType?: string; specification?: ComponentSpec };
        if (payload.componentType !== query.type || !payload.specification) continue;
        references.push({
          title: String(payload.title ?? "Reference design"),
          description: String(payload.description ?? ""),
          specification: payload.specification,
          source: match.kind === "TEMPLATE" ? "YOUR_DESIGN" : "LIBRARY",
          score: match.score,
        });
        if (references.length >= limit) break;
      }
      return references;
    } catch (error) {
      console.warn("[webcraft] design retrieval skipped:", (error as Error).message);
      return [];
    }
  }

  /** Embed a saved design so it can inspire its owner's future generations. */
  async indexTemplate(template: Template): Promise<void> {
    try {
      const description = describeSpec(template.specification);
      const content = `${template.title}. ${template.componentType}. ${description}`;
      const [vector] = await this.embedder.embed([content], "DOCUMENT");
      await this.db.upsertEmbedding({
        kind: "TEMPLATE", refId: template.id, ownerId: template.ownerId, content, contentHash: this.hashOf(content),
        model: this.embedder.name, vector,
        payload: { title: template.title, description: description.slice(0, 300), componentType: template.componentType, specification: template.specification },
      });
    } catch (error) {
      console.warn("[webcraft] could not index design:", (error as Error).message);
    }
  }

  async removeTemplate(templateId: string): Promise<void> {
    try { await this.db.deleteEmbedding("TEMPLATE", templateId); } catch { /* best effort */ }
  }
}
