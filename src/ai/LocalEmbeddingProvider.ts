/**
 * ============================================================================
 * PATTERN : STRATEGY  (ConcreteStrategy - offline, no API key, deterministic)
 * LAYER   : AI Generation Pipeline (retrieval)
 *
 * Feature-hashing embedder: words, word pairs and character trigrams are hashed
 * into a fixed-size signed vector. It captures LEXICAL similarity (shared words
 * and word stems), not deep meaning, but it is free, instant and reproducible,
 * so the whole retrieval pipeline works offline and in tests. With a Gemini key
 * the app switches to GeminiEmbeddingProvider for true semantic search.
 * ============================================================================
 */
import { EmbeddingProvider, EmbeddingPurpose, normalize } from "./EmbeddingProvider";
import { EMBEDDING_DIMENSIONS } from "../persistence/migrations";

const STOP_WORDS = new Set(["a", "an", "the", "and", "or", "of", "for", "to", "in", "on", "with", "that", "this", "is", "it", "my", "me", "i", "we", "our", "your", "as", "at", "be", "by", "from"]);

/** 32-bit FNV-1a hash. */
function fnv1a(text: string, seed = 2166136261): number {
  let hash = seed >>> 0;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619) >>> 0;
  }
  return hash >>> 0;
}

export class LocalEmbeddingProvider implements EmbeddingProvider {
  readonly name = "local-hash-v1";
  readonly dimensions = EMBEDDING_DIMENSIONS;

  async embed(texts: string[], _purpose?: EmbeddingPurpose): Promise<number[][]> {
    return texts.map((text) => this.embedOne(text));
  }

  private embedOne(text: string): number[] {
    const vector = new Array<number>(this.dimensions).fill(0);
    const add = (feature: string, weight: number) => {
      const index = fnv1a(feature) % this.dimensions;
      const sign = fnv1a(feature, 0x9e3779b1) & 1 ? 1 : -1;
      vector[index] += sign * weight;
    };
    const words = (text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).filter((word) => !STOP_WORDS.has(word));
    words.forEach((word, position) => {
      add(`w:${word}`, 1);
      // A crude stem (drop a plural / -ing / -ed ending) lets "forms" match "form".
      const stem = word.replace(/(ing|ed|es|s)$/u, "");
      if (stem.length >= 3 && stem !== word) add(`w:${stem}`, 0.8);
      if (position > 0) add(`b:${words[position - 1]}_${word}`, 0.7);
      if (word.length >= 5) for (let i = 0; i <= word.length - 3; i++) add(`c:${word.slice(i, i + 3)}`, 0.15);
    });
    return normalize(vector);
  }
}
