/**
 * ============================================================================
 * PATTERN : STRATEGY  (interface = "Strategy" participant)
 * LAYER   : AI Generation Pipeline (retrieval)
 *
 *   Strategy          -> EmbeddingProvider   (this file)
 *   ConcreteStrategy  -> GeminiEmbeddingProvider, LocalEmbeddingProvider
 *   Context           -> DesignKnowledgeService
 *
 * CONTRACT
 *   1. Return one L2-normalised vector of `dimensions` numbers per input text,
 *      in the same order.
 *   2. Convert every vendor failure into AIProviderError.
 *   3. `name` identifies the vector space; vectors of different names are
 *      never compared with each other.
 * ============================================================================
 */
export type EmbeddingPurpose = "DOCUMENT" | "QUERY";

export interface EmbeddingProvider {
  readonly name: string;
  readonly dimensions: number;
  embed(texts: string[], purpose: EmbeddingPurpose): Promise<number[][]>;
}

/** Scale a vector to unit length (cosine similarity then equals the dot product). */
export function normalize(vector: number[]): number[] {
  const length = Math.sqrt(vector.reduce((sum, value) => sum + value * value, 0));
  return length === 0 ? vector.slice() : vector.map((value) => value / length);
}
