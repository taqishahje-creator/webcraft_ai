/**
 * ============================================================================
 * PATTERN : STRATEGY  (interface = "Strategy" participant)
 * LAYER   : AI Generation Pipeline
 *
 * GoF PARTICIPANTS in Web-Craft
 *   Strategy          -> AIProvider                (this file)
 *   ConcreteStrategy  -> GeminiProvider (+ any future OpenAI/Anthropic provider)
 *   Context           -> GenerationService         (holds an AIProvider reference)
 *
 * INTENT: define a family of interchangeable algorithms ("ask an LLM for
 * structured output") behind one contract so the Context never changes when
 * the vendor does. This satisfies the Open/Closed Principle (guide 3.2).
 *
 * CONTRACT RULES every implementation must follow (guide 3.2 "document the contract"):
 *   1. Be stateless (no per-request fields) so one instance is safely shared.
 *   2. Return the raw model text; JSON parsing belongs to ResponseParser.
 *   3. Convert every vendor failure into AIProviderError - never leak SDK errors.
 *   4. Contain no business rules.
 * ============================================================================
 */

/** Input to every provider. Vendor-neutral on purpose. */
export interface StructuredOutputRequest {
  /** The fully built prompt (produced by PromptBuilder). */
  prompt: string;
  /** JSON-schema the answer must follow (produced by ComponentTypeRouter). */
  schema: Record<string, unknown>;
}

export interface StructuredOutputResult {
  text: string;
  inputTokens: number;
  outputTokens: number;
}

export interface AIProvider {
  /**
   * Ask the model for output that follows `schema`.
   * @returns raw model output and provider-reported token counts
   * @throws AIProviderError on any vendor/network failure
   */
  generateStructuredOutput(request: StructuredOutputRequest): Promise<StructuredOutputResult>;
}
