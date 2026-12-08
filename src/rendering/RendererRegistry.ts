/**
 * ============================================================================
 * PATTERN : REGISTRY (simple factory) that SUPPORTS the Strategy pattern
 * LAYER   : Rendering
 *
 * PURPOSE: map ComponentType -> ComponentRenderer so the Context
 * (PreviewService) can fetch the right Strategy without any if/else or switch.
 *
 * Guide 3.2: "Register new strategies via factory or DI so existing code does
 * not change". To add a renderer, call register() - no existing class is edited.
 * ============================================================================
 */
import { ComponentType } from "../domain/enums";
import { ComponentRenderer } from "./ComponentRenderer";
import { FormRenderer } from "./FormRenderer";
import { NavbarRenderer } from "./NavbarRenderer";
import { ThemeRenderer } from "./ThemeRenderer";
import { AnimationRenderer } from "./AnimationRenderer";
import { PageRenderer } from "./PageRenderer";
import { ComponentCardRenderer } from "./ComponentCardRenderer";
import { ValidationError } from "../domain/errors";

export class RendererRegistry {
  private readonly renderers = new Map<ComponentType, ComponentRenderer>();

  /** Registers the built-in component and complete-page renderers. */
  constructor() {
    this.register(ComponentType.PAGE, new PageRenderer());
    this.register(ComponentType.COMPONENT, new ComponentCardRenderer());
    this.register(ComponentType.FORM, new FormRenderer());
    this.register(ComponentType.NAVBAR, new NavbarRenderer());
    this.register(ComponentType.THEME, new ThemeRenderer());
    this.register(ComponentType.ANIMATION, new AnimationRenderer());
  }

  /** Add or replace the renderer for a component type. */
  register(type: ComponentType, renderer: ComponentRenderer): void {
    this.renderers.set(type, renderer);
  }

  /** @throws ValidationError if no renderer is registered for `type` */
  get(type: ComponentType): ComponentRenderer {
    const renderer = this.renderers.get(type);
    if (!renderer) throw new ValidationError(`No renderer registered for ${type}`);
    return renderer;
  }
}
