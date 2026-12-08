/**
 * PATTERN : STRATEGY - ConcreteStrategy for ComponentType.THEME
 * Renders design tokens as a visual style-board preview.
 */
import { ComponentRenderer } from "./ComponentRenderer";
import { ComponentSpec } from "../domain/models";

export class ThemeRenderer extends ComponentRenderer {
  render(spec: ComponentSpec): string {
    const t = spec.theme;
    const tokens = typeof spec.properties.tokens === "object" && spec.properties.tokens !== null
      ? spec.properties.tokens as Record<string, unknown> : {};
    const colorToken = (value: unknown, fallback: string) =>
      typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value) ? value : fallback;
    const accent = colorToken(tokens.accent, t.primaryColor);
    const surface = colorToken(tokens.surface, t.backgroundColor);
    const spacing = typeof tokens.spacing === "string" && /^\d+(?:px|rem)$/.test(tokens.spacing) ? tokens.spacing : "8px";
    const primary = this.esc(t.primaryColor);
    const background = this.esc(t.backgroundColor);
    const radius = this.esc(t.borderRadius);
    const font = this.esc(t.fontFamily);
    return `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>
      *{box-sizing:border-box}body{margin:0;min-height:100vh;padding:clamp(20px,5vw,56px);background:${background};color:#172033;font:14px/1.5 ${font}}
      main{max-width:880px;margin:auto}.eyebrow{color:${primary};font-size:10px;font-weight:850;letter-spacing:.16em;text-transform:uppercase}h1{margin:10px 0;font-size:clamp(28px,5vw,52px);line-height:1.04;letter-spacing:-.06em}p{color:#69758b;max-width:60ch}
      .tokens{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:${spacing};margin:30px 0}.token{min-height:112px;padding:14px;border:1px solid #ffffffc9;border-radius:${radius};background:#fff;box-shadow:0 12px 35px #17203312}.swatch{height:46px;margin-bottom:12px;border-radius:calc(${radius} * .65);background:var(--swatch)}.token b,.token small{display:block}.token b{font-size:11px}.token small{margin-top:3px;color:#7a8598;font-size:9px}
      .sample{padding:clamp(20px,4vw,36px);border:1px solid #ffffffd9;border-radius:${radius};background:${surface};box-shadow:0 22px 56px #17203316}.sample h2{margin:0 0 7px;font-size:clamp(20px,3vw,30px);letter-spacing:-.05em}.sample p{margin:0 0 18px}.sample button{border:0;border-radius:${radius};padding:11px 15px;background:${accent};color:#fff;font:700 11px ${font}}
      @media(max-width:620px){.tokens{grid-template-columns:repeat(2,minmax(0,1fr))}}
    </style></head><body><main><span class="eyebrow">Design language / tokens</span><h1>A system with a point of view.</h1><p>A practical color, spacing, and surface foundation that stays consistent from the first interaction to the last.</p>
      <div class="tokens"><article class="token"><div class="swatch" style="--swatch:${this.esc(accent)}"></div><b>Accent</b><small>${this.esc(accent)}</small></article><article class="token"><div class="swatch" style="--swatch:${this.esc(surface)}"></div><b>Surface</b><small>${this.esc(surface)}</small></article><article class="token"><div class="swatch" style="--swatch:${this.esc(primary)}"></div><b>Primary</b><small>${this.esc(primary)}</small></article><article class="token"><div class="swatch" style="--swatch:#172033"></div><b>Typography</b><small>${this.esc(font)}</small></article></div>
      <article class="sample"><span class="eyebrow">Component example</span><h2>Make the next step feel clear.</h2><p>These tokens carry through to buttons, cards, and every detail in the system.</p><button type="button">Explore the system</button></article></main></body></html>`;
  }
}
