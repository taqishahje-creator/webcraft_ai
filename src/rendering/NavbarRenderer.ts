/**
 * PATTERN : STRATEGY - ConcreteStrategy for ComponentType.NAVBAR
 * Renders spec.properties.brand and spec.properties.links[] as a <nav>.
 */
import { ComponentRenderer } from "./ComponentRenderer";
import { ComponentSpec } from "../domain/models";

export class NavbarRenderer extends ComponentRenderer {
  render(spec: ComponentSpec): string {
    const links = (spec.properties.links as any[] | undefined) ?? [];
    const primary = this.esc(spec.theme.primaryColor);
    const bg = this.esc(spec.theme.backgroundColor);
    const radius = this.esc(spec.theme.borderRadius);
    const font = this.esc(spec.theme.fontFamily);
    const items = links.map((link) => {
      const href = typeof link.href === "string" && (/^#[a-zA-Z0-9_-]+$/.test(link.href) || /^\/(?!\/)/.test(link.href) || /^https?:\/\//i.test(link.href)) ? link.href : "#";
      return `<a href="${this.esc(href)}">${this.esc(link.label ?? "Link")}</a>`;
    }).join("");
    return `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>
      *{box-sizing:border-box}body{margin:0;background:${bg};font:14px ${font};color:#172033}nav{height:72px;margin:24px;display:flex;align-items:center;gap:28px;padding:0 24px;background:#fff;border:1px solid #e8ebf2;border-radius:${radius};box-shadow:0 14px 38px #17203312}strong{margin-right:auto;font-size:16px}a{text-decoration:none;color:#69758b;font-size:13px;font-weight:700}a:last-child{margin-left:8px;padding:9px 14px;border-radius:${radius};background:${primary};color:#fff}
    </style></head><body><nav><strong>${this.esc(spec.properties.brand ?? "Web-Craft")}</strong>${items}</nav></body></html>`;
  }
}
