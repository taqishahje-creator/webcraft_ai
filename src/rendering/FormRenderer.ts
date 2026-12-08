/**
 * PATTERN : STRATEGY - ConcreteStrategy for ComponentType.FORM
 * Renders spec.properties.fields[] and spec.properties.submitLabel as an HTML form.
 */
import { ComponentRenderer } from "./ComponentRenderer";
import { ComponentSpec } from "../domain/models";

export class FormRenderer extends ComponentRenderer {
  render(spec: ComponentSpec): string {
    const fields = (spec.properties.fields as any[] | undefined) ?? [];
    const primary = this.esc(spec.theme.primaryColor);
    const bg = this.esc(spec.theme.backgroundColor);
    const radius = this.esc(spec.theme.borderRadius);
    const font = this.esc(spec.theme.fontFamily);
    const allowedTypes = new Set(["text", "email", "password", "tel", "url", "number", "checkbox", "radio", "date"]);
    const mode = this.esc(spec.properties.mode ?? "form");
    const heading = this.esc(spec.properties.title ?? (mode === "login" ? "Welcome back" : "Let's get started"));
    const subtitle = this.esc(spec.properties.subtitle ?? "A few details are all we need to get you moving.");
    const inputs = fields.map((field) => {
      const type = allowedTypes.has(String(field.type)) ? String(field.type) : "text";
      const name = this.esc(field.name ?? "field");
      const label = this.esc(field.label ?? field.name ?? "Field");
      const input = type === "checkbox"
        ? `<span class="checkbox"><input name="${name}" type="checkbox" ${field.required ? "required" : ""}> ${label}</span>`
        : `<span>${label}</span><input name="${name}" type="${type}" ${field.required ? "required" : ""} placeholder="${label}">`;
      return `<label>${input}</label>`;
    }).join("");
    return `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>
      *{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;padding:32px;background:radial-gradient(ellipse at 10% 0%,${primary}18,transparent 55%),${bg};color:#172033;font:14px/1.5 ${font}}
      form{width:min(440px,100%);display:grid;gap:16px;padding:clamp(24px,6vw,36px);background:#ffffffed;border:1px solid #fff;border-radius:${radius};box-shadow:0 24px 70px #17203320;animation:enter .55s cubic-bezier(.2,.8,.2,1) both}
      .heading{margin-bottom:3px}.eyebrow{color:${primary};font-size:10px;font-weight:800;letter-spacing:.14em;text-transform:uppercase}.heading h1{font-size:29px;letter-spacing:-.05em;line-height:1.1;margin:7px 0}.heading p{color:#73809a;font-size:12px;margin:0}
      label{display:grid;gap:7px;color:#3f4a60;font-size:12px;font-weight:700}input:not([type=checkbox]){width:100%;height:46px;padding:0 12px;border:1px solid #dfe4ee;border-radius:9px;font:14px ${font};outline:none;transition:border .2s,box-shadow .2s}input:focus{border-color:${primary};box-shadow:0 0 0 3px ${primary}22}.checkbox{display:flex;align-items:center;gap:8px;font-size:11px}.checkbox input{accent-color:${primary}}
      .form-meta{display:flex;justify-content:space-between;color:#73809a;font-size:11px}.form-meta a,.switch{color:${primary};text-decoration:none;font-weight:700}.submit{height:46px;border:0;border-radius:${radius};background:linear-gradient(115deg,${primary},${primary}d9);color:#fff;font-weight:800;box-shadow:0 9px 22px ${primary}35;transition:transform .2s}.submit:hover{transform:translateY(-2px)}.switch{display:block;text-align:center;font-size:11px}
      @keyframes enter{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:none}}@media(prefers-reduced-motion:reduce){*,*:before,*:after{animation-duration:.01ms!important;transition-duration:.01ms!important}}
    </style></head><body><form><header class="heading"><span class="eyebrow">${mode === "login" ? "Your workspace" : "Welcome"}</span><h1>${heading}</h1><p>${subtitle}</p></header>${inputs}${mode === "login" ? `<div class="form-meta"><label class="checkbox"><input type="checkbox" name="remember"> Remember me</label><a href="#forgot">${this.esc(spec.properties.secondaryLabel ?? "Forgot password?")}</a></div>` : ""}<button class="submit" type="submit">${this.esc(spec.properties.submitLabel ?? "Submit")}</button>${mode !== "login" && spec.properties.secondaryLabel ? `<a class="switch" href="#account">${this.esc(spec.properties.secondaryLabel)}</a>` : ""}</form><script>document.querySelector("form").addEventListener("submit",function(event){event.preventDefault();if(!event.currentTarget.reportValidity())return;const button=event.currentTarget.querySelector(".submit");button.disabled=true;button.textContent="Submitted";const message=document.createElement("p");message.setAttribute("role","status");message.textContent="Demo submitted. Connect this form to your service to receive responses.";event.currentTarget.append(message)})</script></body></html>`;
  }
}
