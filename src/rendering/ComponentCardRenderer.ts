import { ComponentRenderer } from "./ComponentRenderer";
import { ComponentSpec } from "../domain/models";

/** Renders one focused interface segment such as a feature, quote, or metric card. */
export class ComponentCardRenderer extends ComponentRenderer {
  render(spec: ComponentSpec): string {
    const p = spec.properties;
    const primary = this.esc(spec.theme.primaryColor);
    const bg = this.esc(spec.theme.backgroundColor);
    const radius = this.esc(spec.theme.borderRadius);
    const font = this.esc(spec.theme.fontFamily);
    const variant = ["pricing", "testimonial", "stat", "action"].includes(String(p.variant)) ? String(p.variant) : "feature";
    const items = Array.isArray(p.items) ? p.items.slice(0, 4) : [];
    const itemMarkup = items.map((item: any) =>
      `<li><span class="check">✦</span><span><b>${this.esc(item.title ?? item.label ?? "Thoughtfully designed")}</b><small>${this.esc(item.description ?? "")}</small></span></li>`
    ).join("");
    const value = p.value ? `<div class="value">${this.esc(p.value)}</div>` : "";
    const quote = variant === "testimonial" ? `<div class="stars" aria-label="5 out of 5 stars">★★★★★</div>` : "";
    const action = p.actionLabel ? `<a class="action" href="#details">${this.esc(p.actionLabel)} <span aria-hidden="true">↗</span></a>` : "";
    return `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>
      *{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;padding:32px;background:radial-gradient(ellipse at 10% 0%,${primary}18,transparent 55%),${bg};color:#172033;font:14px/1.6 ${font}}
      .card{position:relative;overflow:hidden;width:min(520px,100%);padding:clamp(24px,6vw,42px);border:1px solid #ffffffc9;border-radius:${radius};background:linear-gradient(145deg,#fffefa,#fff 60%,${primary}0b);box-shadow:0 30px 80px #1720331a;animation:rise .65s cubic-bezier(.2,.8,.2,1) both}
      .card:before{content:"";position:absolute;width:220px;height:220px;right:-115px;top:-125px;border-radius:50%;background:${primary}16;filter:blur(2px)}
      .eyebrow{display:inline-flex;align-items:center;gap:7px;color:${primary};font-size:10px;font-weight:800;letter-spacing:.15em;text-transform:uppercase}.eyebrow:before{content:"";width:18px;height:1px;background:${primary}}
      h1{position:relative;margin:15px 0 10px;font-size:clamp(26px,5vw,39px);line-height:1.08;letter-spacing:-.055em}p{position:relative;margin:0;color:#69758b;font-size:14px;max-width:48ch}.value{margin:18px 0 3px;color:${primary};font-size:clamp(42px,8vw,64px);font-weight:850;line-height:1;letter-spacing:-.07em}.stars{margin-top:20px;color:#edaa35;letter-spacing:.16em}
      ul{position:relative;list-style:none;padding:0;margin:24px 0 0;display:grid;gap:15px}li{display:flex;gap:12px;align-items:flex-start}.check{display:grid;place-items:center;width:22px;height:22px;flex:none;border-radius:8px;background:${primary}14;color:${primary};font-size:12px}li b,li small{display:block}li b{font-size:12px}li small{margin-top:2px;color:#7c8799;font-size:11px}
      .action{position:relative;display:inline-flex;align-items:center;gap:12px;margin-top:27px;padding:12px 16px;border-radius:10px;background:${primary};color:white;text-decoration:none;font-size:12px;font-weight:800;box-shadow:0 9px 22px ${primary}38;transition:transform .2s,box-shadow .2s}.action:hover{transform:translateY(-2px);box-shadow:0 14px 28px ${primary}45}
      @keyframes rise{from{opacity:0;transform:translateY(14px) scale(.99)}to{opacity:1;transform:none}}@media(prefers-reduced-motion:reduce){*,*:before,*:after{animation-duration:.01ms!important;transition-duration:.01ms!important}}
    </style></head><body><article class="card ${variant}"><span class="eyebrow">${this.esc(p.eyebrow ?? p.label ?? "A considered detail")}</span><h1>${this.esc(p.title ?? "A little more clarity.")}</h1><p>${this.esc(p.description ?? "Designed to make the important things feel effortless.")}</p>${value}${quote}${itemMarkup ? `<ul>${itemMarkup}</ul>` : ""}${action}</article></body></html>`;
  }
}
