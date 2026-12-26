/**
 * ============================================================================
 * PATTERN : FACADE  (also the CONTEXT of the AIProvider Strategy)
 * LAYER   : AI Generation Pipeline
 *
 * INTENT: provide ONE simple entry point - generateComponent() - to a whole
 * subsystem. Callers (Next.js routes, UI) never see the internal steps:
 *
 *   validate prompt -> route type + schema -> retrieve reference designs (RAG)
 *     -> build prompt (Builder) -> call AI (Strategy, via Adapter)
 *     -> parse -> normalise -> validate spec -> (optional) critique and improve
 *
 * SUBSYSTEM CLASSES COORDINATED
 *   AIProvider (Strategy)  ComponentTypeRouter  ResponseParser  SchemaValidator
 *   + ReferenceRetriever (optional port to the RAG store)
 *   + PromptBuilder, created per request (Builder)
 *
 * MANAGEMENT RULES (guide 3.1)
 *   - Thin: it delegates; it does no parsing/rendering/SDK work itself.
 *   - Never calls the database or the Gemini SDK directly.
 *   - Depends on the AIProvider INTERFACE, never on GeminiProvider.
 *   - If it grows, extract AIGenerationPipeline and keep this Facade short.
 * ============================================================================
 */
import { AIProvider } from "../ai/AIProvider";
import { PromptBuilder } from "../ai/PromptBuilder";
import { DesignReference, ReferenceRetriever } from "../ai/ReferenceRetriever";
import { ComponentTypeRouter } from "../ai/ComponentTypeRouter";
import { ResponseParser } from "../ai/ResponseParser";
import { SchemaValidator } from "../validation/SchemaValidator";
import { ComponentSpec } from "../domain/models";
import { ComponentType } from "../domain/enums";
import { AIProviderError, ParseError } from "../domain/errors";

/** Input to the Facade. */
export interface GenerationRequest {
  /** Natural-language description, e.g. "a login form with email and password". */
  prompt: string;
  /** Optional explicit type; skips keyword detection. */
  componentType?: ComponentType;
  /** Optional style hint passed to the PromptBuilder. */
  style?: string;
  /** The caller, so retrieval can include their own saved designs. */
  userId?: string;
}

export interface GenerationResult {
  specification: ComponentSpec;
  usage: { inputTokens: number; outputTokens: number; creditsUsed: number };
  /** Titles of the reference designs that informed this generation. */
  references: Array<{ title: string; source: DesignReference["source"] }>;
}

export class GenerationService {
  /**
   * Every collaborator is injected (Dependency Injection), so tests can pass
   * fakes and the composition root decides the concrete AI vendor.
   * @param maxRetries extra attempts after a transient failure (default 1)
   * @param retriever  optional RAG port; absent = plain prompting
   * @param refine     run a second AI pass that critiques and improves the draft
   */
  constructor(
    private readonly provider: AIProvider,        // Strategy (Context role)
    private readonly router: ComponentTypeRouter,
    private readonly parser: ResponseParser,
    private readonly validator: SchemaValidator,
    private readonly maxRetries = 1,
    private readonly retriever?: ReferenceRetriever,
    private readonly refine = false
  ) {}

  /**
   * THE Facade method (diagram: generateComponent()).
   * @throws ValidationError | AIProviderError | ParseError
   */
  async generateComponent(req: GenerationRequest): Promise<ComponentSpec> {
    return (await this.generateWithUsage(req)).specification;
  }

  async generateWithUsage(req: GenerationRequest): Promise<GenerationResult> {
    // Step 1 - reject bad input before spending an AI call.
    this.validatePrompt(req.prompt);

    // Step 2 - ComponentTypeRouter: which component, and which output schema?
    const type = this.router.selectComponentType(req.prompt, req.componentType);
    const schema = this.router.getSchema(type);

    // Step 2b - RAG: nearest curated and personal designs of the same type.
    const references = await this.retriever?.retrieve({ prompt: req.prompt, type, style: req.style, userId: req.userId }) ?? [];

    // Step 3 - Builder: assemble the prompt. A NEW builder per request keeps the
    // Facade stateless and safe for concurrent requests. A retry drops the references:
    // if the first answer was unusable, the simplest prompt is the safest one.
    const buildPrompt = (withReferences: boolean) => new PromptBuilder()
      .forRequest(req.prompt)
      .forComponent(type)
      .withSchema(schema)
      .withStyle(req.style ?? "")
      .withExamples(withReferences ? references.map((ref) => ({ title: ref.title, description: ref.description, specification: ref.specification })) : [])
      .buildPrompt();

    // Steps 4-7 - call AI, parse, normalise, validate; retry transient failures.
    let inputTokens = 0;
    let outputTokens = 0;
    for (let attempt = 0; ; attempt++) {
      try {
        // Step 4 - Strategy/Adapter: the concrete vendor is hidden behind AIProvider.
        const result = await this.provider.generateStructuredOutput({ prompt: buildPrompt(attempt === 0), schema });
        inputTokens += result.inputTokens;
        outputTokens += result.outputTokens;
        // Step 5 - ResponseParser: text -> object -> strict ComponentSpec (and reject broken answers).
        const spec = this.parser.normalizeOutput(this.parser.parseResponse(result.text), type);
        this.parser.assertComplete(spec);
        // Step 6 - SchemaValidator: final safety net before returning.
        this.validator.validateSpecification(spec);
        // Step 6b - optional second opinion; never allowed to fail the request.
        let finalSpec = spec;
        if (this.refine) {
          const improved = await this.improve(req, type, schema, spec);
          if (improved) {
            finalSpec = improved.spec;
            inputTokens += improved.inputTokens;
            outputTokens += improved.outputTokens;
          }
        }
        return {
          specification: finalSpec,
          usage: { inputTokens, outputTokens, creditsUsed: 1 },
          references: references.map((ref) => ({ title: ref.title, source: ref.source })),
        };
      } catch (err) {
        // Step 7 - give up, or loop for another attempt.
        if (!this.handleFailure(err, attempt)) throw err;
      }
    }
  }

  /** Critique-and-improve pass. Returns null when the second opinion is unusable. */
  private async improve(req: GenerationRequest, type: ComponentType, schema: Record<string, unknown>, draft: ComponentSpec) {
    try {
      const prompt = new PromptBuilder()
        .forRequest(req.prompt).forComponent(type).withSchema(schema).withStyle(req.style ?? "")
        .forRefinement(draft).buildPrompt();
      const result = await this.provider.generateStructuredOutput({ prompt, schema });
      const spec = this.parser.normalizeOutput(this.parser.parseResponse(result.text), type);
      this.parser.assertComplete(spec);
      this.validator.validateSpecification(spec);
      return { spec, inputTokens: result.inputTokens, outputTokens: result.outputTokens };
    } catch {
      return null;
    }
  }

  /** Diagram operation validatePrompt(): delegates to SchemaValidator. */
  validatePrompt(prompt: unknown): void {
    this.validator.validateRequest(prompt);
  }

  /**
   * Diagram operation handleFailure(): decide whether another attempt is allowed.
   * Only transient failures (bad JSON, provider hiccup) are retried; validation
   * errors are the caller's fault and retrying would not help.
   */
  handleFailure(err: unknown, attempt: number): boolean {
    const isTransient = err instanceof ParseError || err instanceof AIProviderError;
    return isTransient && attempt < this.maxRetries;
  }
}
