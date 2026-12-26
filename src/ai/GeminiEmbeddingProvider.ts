/**
 * ============================================================================
 * PATTERN : ADAPTER  (+ ConcreteStrategy of EmbeddingProvider)
 * LAYER   : AI Generation Pipeline (retrieval)
 *
 *   Target -> EmbeddingProvider   Adaptee -> @google/genai   Adapter -> this class
 *
 * Like GeminiProvider this file is allowed to import the Gemini SDK. It asks
 * for 768-dimension vectors (Matryoshka truncation) and re-normalises them,
 * because truncated Gemini vectors are not unit length.
 * ============================================================================
 */
import { GoogleGenAI } from "@google/genai";
import { EmbeddingProvider, EmbeddingPurpose, normalize } from "./EmbeddingProvider";
import { AIProviderError } from "../domain/errors";
import { EMBEDDING_DIMENSIONS } from "../persistence/migrations";

const MAX_BATCH = 50;

export class GeminiEmbeddingProvider implements EmbeddingProvider {
  readonly dimensions = EMBEDDING_DIMENSIONS;
  private readonly client: GoogleGenAI;

  constructor(apiKey: string, private readonly model: string = "gemini-embedding-001") {
    this.client = new GoogleGenAI({ apiKey });
  }

  get name(): string { return `${this.model}@${this.dimensions}`; }

  async embed(texts: string[], purpose: EmbeddingPurpose): Promise<number[][]> {
    const vectors: number[][] = [];
    try {
      for (let start = 0; start < texts.length; start += MAX_BATCH) {
        const batch = texts.slice(start, start + MAX_BATCH);
        const response = await this.client.models.embedContent({
          model: this.model,
          contents: batch,
          config: {
            taskType: purpose === "QUERY" ? "RETRIEVAL_QUERY" : "RETRIEVAL_DOCUMENT",
            outputDimensionality: this.dimensions,
          },
        });
        const embeddings = response.embeddings ?? [];
        if (embeddings.length !== batch.length) throw new Error("Embedding count did not match the request.");
        for (const embedding of embeddings) {
          if (!embedding.values || embedding.values.length !== this.dimensions) throw new Error("Unexpected embedding size.");
          vectors.push(normalize(embedding.values));
        }
      }
      return vectors;
    } catch (error) {
      throw new AIProviderError(`Gemini embedding request failed: ${(error as Error).message}`);
    }
  }
}
