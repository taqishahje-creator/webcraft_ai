/**
 * ============================================================================
 * PATTERN : ADAPTER  (+ it is also a ConcreteStrategy of AIProvider)
 * LAYER   : AI Generation Pipeline
 *
 * GoF PARTICIPANTS
 *   Target   -> AIProvider              (the interface our system expects)
 *   Adaptee  -> GoogleGenAI (@google/genai SDK; incompatible method names/shapes)
 *   Adapter  -> GeminiProvider          (this class)
 *   Client   -> GenerationService       (only knows Target)
 *
 * INTENT: make an existing, incompatible class (Google SDK) work through the
 * interface our system already uses. Vendor isolation: the rest of the code
 * base never imports "@google/genai".
 *
 * MANAGEMENT RULES (guide 3.3) applied here
 *   - This is the ONLY file allowed to import the Gemini SDK.
 *   - Thin: only translates calls and data shapes. No business rules.
 *   - SDK errors are converted to the domain exception AIProviderError.
 *   - Fully implements AIProvider, so it can be replaced without touching callers.
 *   - Stateless (the SDK client is configuration, not per-request state).
 * ============================================================================
 */
import { GoogleGenAI } from "@google/genai";
import { AIProvider, StructuredOutputRequest } from "./AIProvider";
import { AIProviderError } from "../domain/errors";

export class GeminiProvider implements AIProvider {
  /** The Adaptee: the vendor SDK client. Private so nobody can bypass the Adapter. */
  private readonly client: GoogleGenAI;

  /**
   * @param apiKey Gemini API key (injected from the composition root, never hard-coded)
   * @param model  Gemini model id (diagram attribute `- model : String`)
   */
  constructor(apiKey: string, private readonly model: string = "gemini-3.5-flash-lite") {
    this.client = new GoogleGenAI({ apiKey });
  }

  /**
   * Target method implemented by translating to the Adaptee's API:
   *   our   { prompt, schema }      ->  SDK { contents, config.responseSchema }
   *   SDK   response.text           ->  our   plain string
   */
  async generateStructuredOutput({ prompt, schema }: StructuredOutputRequest) {
    try {
      // 1. Translate our request into the SDK's call shape.
      const response = await this.client.models.generateContent({
        model: this.model,
        contents: prompt,
        config: {
          responseMimeType: "application/json", // force JSON output
          maxOutputTokens: 12288, // a complete page needs well under this; stops a runaway answer
          // responseJsonSchema accepts standard JSON Schema (the older responseSchema
          // is stricter about shapes such as untyped nested objects).
          responseJsonSchema: schema,
        },
      });

      // 2. Guard against an empty answer so callers always get real text.
      if (!response.text) throw new Error("Empty response from model");

      // 3. Translate the SDK's response back into our simple contract.
      return {
        text: response.text,
        inputTokens: response.usageMetadata?.promptTokenCount ?? Math.ceil(prompt.length / 4),
        outputTokens: response.usageMetadata?.candidatesTokenCount ?? Math.ceil(response.text.length / 4),
      };
    } catch (err) {
      // 4. Never leak SDK errors: convert to a domain exception.
      throw new AIProviderError(`Gemini request failed: ${(err as Error).message}`);
    }
  }
}
