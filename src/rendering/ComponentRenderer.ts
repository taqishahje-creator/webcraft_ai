/**
 * ============================================================================
 * PATTERN : STRATEGY  (abstract class = "Strategy" participant)
 * LAYER   : Rendering
 *
 * GoF PARTICIPANTS
 *   Strategy          -> ComponentRenderer (this abstract class)
 *   ConcreteStrategy  -> FormRenderer, NavbarRenderer, ThemeRenderer, AnimationRenderer
 *   Context           -> PreviewService (selects a renderer via RendererRegistry)
 *
 * INTENT: each component type is rendered by a different algorithm, but all
 * share ONE interface, so the Context never needs if/else on the type.
 *
 * Rules (guide 3.2): renderers are stateless (easy to test and reuse) and each
 * has exactly one reason to change.
 *
 * The protected helpers below are shared by subclasses so each concrete
 * renderer stays tiny and focused.
 * ============================================================================
 */
import { ComponentSpec, ThemeConfig } from "../domain/models";

export abstract class ComponentRenderer {
  /** Diagram operation render(): turn a specification into HTML or CSS text. */
  abstract render(spec: ComponentSpec): string;

  /** Convert theme tokens into inline CSS custom properties. */
  protected css(theme: ThemeConfig): string {
    return (
      `--primary:${theme.primaryColor};--bg:${theme.backgroundColor};` +
      `--radius:${theme.borderRadius};font-family:${theme.fontFamily};`
    );
  }

  /**
   * Escape text before inserting it in HTML. AI output is untrusted input, so
   * this prevents HTML/script injection (XSS) in rendered previews.
   */
  protected esc(value: unknown): string {
    const map: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
    return String(value ?? "").replace(/[&<>"']/g, (c) => map[c]);
  }
}
