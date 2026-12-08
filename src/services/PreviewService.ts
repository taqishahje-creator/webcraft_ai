/**
 * ============================================================================
 * PATTERN : STRATEGY - this class is the CONTEXT for the renderer family
 * LAYER   : Application Services
 *
 * It never switches on ComponentType. It asks RendererRegistry for the right
 * ComponentRenderer (Strategy) and delegates. Adding a new renderer requires
 * NO change here (Open/Closed Principle).
 *
 * Diagram operations: createPreview(), applyChanges().
 * ============================================================================
 */
import { ComponentSpec } from "../domain/models";
import { RendererRegistry } from "../rendering/RendererRegistry";

/** What the UI/embed receives: rendered output plus the spec that produced it. */
export interface Preview {
  html: string;
  spec: ComponentSpec;
}

export class PreviewService {
  constructor(private readonly renderers: RendererRegistry) {}

  /** Render a spec using the Strategy registered for its type. */
  createPreview(spec: ComponentSpec): Preview {
    const renderer = this.renderers.get(spec.type); // pick Strategy
    return { spec, html: renderer.render(spec) };   // delegate to Strategy
  }

  /**
   * Apply user edits and re-render. Immutable: builds a NEW spec, the original
   * is untouched, so history/versions stay correct.
   */
  applyChanges(spec: ComponentSpec, changes: Partial<Pick<ComponentSpec, "properties" | "theme">>): Preview {
    return this.createPreview({
      ...spec,
      properties: { ...spec.properties, ...changes.properties },
      theme: { ...spec.theme, ...changes.theme },
    });
  }
}
