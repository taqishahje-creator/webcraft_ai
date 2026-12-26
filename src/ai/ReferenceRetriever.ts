/**
 * ROLE    : Port (interface) between GenerationService and the retrieval subsystem.
 * LAYER   : AI Generation Pipeline
 *
 * GenerationService depends on this small interface, not on the vector database
 * or the embedding vendor, so tests can pass a fake and retrieval can be turned
 * off entirely (no retriever = plain prompting).
 */
import { ComponentSpec } from "../domain/models";
import { ComponentType } from "../domain/enums";

export interface DesignReference {
  title: string;
  description: string;
  specification: ComponentSpec;
  /** Where it came from: the curated library or the user's own saved designs. */
  source: "LIBRARY" | "YOUR_DESIGN";
  score: number;
}

export interface ReferenceQuery {
  prompt: string;
  type: ComponentType;
  style?: string;
  userId?: string;
}

export interface ReferenceRetriever {
  /** Never throws: retrieval is an enhancement, so failures yield an empty list. */
  retrieve(query: ReferenceQuery): Promise<DesignReference[]>;
}
