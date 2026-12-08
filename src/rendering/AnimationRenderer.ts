/**
 * PATTERN : STRATEGY - ConcreteStrategy for ComponentType.ANIMATION
 * Renders a self-contained, interactive motion demo.
 */
import { ComponentRenderer } from "./ComponentRenderer";
import { ComponentSpec } from "../domain/models";

export class AnimationRenderer extends ComponentRenderer {
  render(spec: ComponentSpec): string {
    const p = spec.properties;
    const rawTarget = typeof p.target === "string" ? p.target : "";
    const target = /^[.#]?[A-Za-z][A-Za-z0-9_-]*(?:\s+[.#]?[A-Za-z][A-Za-z0-9_-]*)*$/.test(rawTarget)
      ? rawTarget : ".animated";
    const rawDuration = Number(p.durationMs ?? 400);
    const duration = Number.isFinite(rawDuration) ? Math.min(3000, Math.max(100, Math.round(rawDuration))) : 400;
    const easings = new Set(["linear", "ease", "ease-in", "ease-out", "ease-in-out"]);
    const easing = typeof p.easing === "string" && easings.has(p.easing) ? p.easing : "ease";
    const trigger = p.trigger === "hover" ? "hover" : "load";
    const selector = trigger === "hover" ? `${target}:is(:hover,:focus-visible)` : target;
    const safeDemoTags = new Set(["div", "span", "button", "article", "section", "main", "header", "aside"]);
    const initialMotion = trigger === "hover" ? "opacity:.75;transform:scale(.97)" : "opacity:0;transform:translateY(8px)";
    const demo = target.split(/\s+/).reverse().reduce((content, part) => {
      if (part.startsWith(".")) return `<div class="${this.esc(part.slice(1))}" tabindex="0">${content}</div>`;
      if (part.startsWith("#")) return `<div id="${this.esc(part.slice(1))}" tabindex="0">${content}</div>`;
      const tag = part.toLowerCase();
      return safeDemoTags.has(tag) ? `<${tag} tabindex="0">${content}</${tag}>` : `<div class="demo-target" tabindex="0">${content}</div>`;
    }, `<span class="demo-icon" aria-hidden="true">✦</span><strong>Good things are in motion.</strong><small>${trigger === "hover" ? "Hover or focus to replay" : "A little motion, right on cue"}</small>`);
    return `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>
      *{box-sizing:border-box}body{display:grid;place-items:center;min-height:100vh;margin:0;padding:24px;background:${this.esc(spec.theme.backgroundColor)};font:14px/1.5 ${this.esc(spec.theme.fontFamily)};color:#273248}
      .demo-card{width:min(360px,100%);padding:24px;border:1px solid #ffffffd9;border-radius:${this.esc(spec.theme.borderRadius)};background:#fff;box-shadow:0 22px 60px #29324818;display:grid;gap:8px}
      .demo-icon{display:grid;place-items:center;width:40px;height:40px;margin-bottom:8px;border-radius:12px;background:${this.esc(spec.theme.primaryColor)};color:#fff;font-size:18px}
      .demo-card strong{font-size:17px;letter-spacing:-.03em}.demo-card small{color:#778197;font-size:11px}
      ${selector}{animation:wc-anim ${duration}ms ${easing} 1}
      @keyframes wc-anim{from{${initialMotion}}to{opacity:1;transform:none}}
      @media(prefers-reduced-motion:reduce){*,*:before,*:after{animation-duration:.01ms!important;animation-iteration-count:1!important;transition-duration:.01ms!important}}
    </style></head><body><article class="demo-card" tabindex="0">${demo}</article></body></html>`;
  }
}
