import { ComponentRenderer } from "./ComponentRenderer";
import { ComponentSpec } from "../domain/models";

type PageSection = {
  kicker?: unknown;
  title?: unknown;
  body?: unknown;
  cardTitle?: unknown;
  cardBody?: unknown;
  imageUrl?: unknown;
  layout?: unknown;
};

type PageLink = { label?: unknown; href?: unknown };
type GalleryItem = { title?: unknown; description?: unknown; imageUrl?: unknown };
type StatItem = { value?: unknown; label?: unknown };
type PriceTier = { name?: unknown; price?: unknown; period?: unknown; features?: unknown; highlighted?: unknown; ctaLabel?: unknown };
type Testimonial = { quote?: unknown; author?: unknown; role?: unknown };
type FaqItem = { question?: unknown; answer?: unknown };

/** Renders a complete, responsive single-page experience from a page spec. */
export class PageRenderer extends ComponentRenderer {
  render(spec: ComponentSpec): string {
    const properties = spec.properties;
    const links: PageLink[] = Array.isArray(properties.navLinks) ? properties.navLinks.slice(0, 6) : [];
    const sections: PageSection[] = Array.isArray(properties.sections) ? properties.sections.slice(0, 6) : [];
    const gallery: GalleryItem[] = Array.isArray(properties.gallery) ? properties.gallery.slice(0, 6) : [];
    const heroImage = this.safeImageUrl(properties.imageUrl);
    const primary = this.esc(spec.theme.primaryColor);
    const background = this.esc(spec.theme.backgroundColor);
    const font = this.esc(spec.theme.fontFamily);
    const radius = this.esc(spec.theme.borderRadius);
    const brand = this.esc(properties.brand || "Your Brand");
    const title = this.esc(properties.title || "Make your next idea real.");
    const subtitle = this.esc(properties.subtitle || "A thoughtful digital experience shaped around your idea.");
    const cta = this.esc(properties.ctaLabel || "Explore");
    const visualStyles = ["STANDARD", "GLASS", "EDITORIAL", "BRUTALIST", "AURORA"];
    const visualStyle = typeof properties.visualStyle === "string" && visualStyles.includes(properties.visualStyle)
      ? properties.visualStyle : "STANDARD";
    const styleClass = visualStyle.toLowerCase();
    const patterns = ["NONE", "STRIPES", "GRID", "DOTS"];
    const backgroundPattern = typeof properties.backgroundPattern === "string" && patterns.includes(properties.backgroundPattern)
      ? properties.backgroundPattern : "NONE";
    const hasPattern = backgroundPattern !== "NONE";
    const glass = visualStyle === "GLASS";
    const pageBackground = backgroundPattern === "STRIPES"
      ? "repeating-linear-gradient(90deg,#101010 0 22px,#f8f8f8 22px 44px)"
      : backgroundPattern === "GRID"
        ? "linear-gradient(#17203310 1px,transparent 1px),linear-gradient(90deg,#17203310 1px,transparent 1px),#f7f3ed"
        : backgroundPattern === "DOTS"
          ? "radial-gradient(#a7a0e822 1px,transparent 1px),#111827"
          : background;
    const surface = glass ? "rgba(255,255,255,.86)" : "#ffffff";

    const sectionMarkup = sections.length ? sections.map((section, index) => {
      const image = this.safeImageUrl(section.imageUrl);
      const sectionTitle = section.title || "Designed for momentum";
      const imageMarkup = image
        ? `<img class="wc-section-image" src="${this.esc(image)}" alt="${this.esc(section.cardTitle || sectionTitle)}" loading="lazy">`
        : "";
      return `<article id="${index === 0 ? "features" : index === 1 ? "about" : `section-${index + 1}`}" class="wc-section ${index % 2 ? "wc-muted" : ""}${section.layout === "REVERSE" ? " wc-reverse" : section.layout === "CENTERED" ? " wc-centered" : ""}" style="--delay:${Math.min(index, 5) * 90}ms">
        <div class="wc-section-copy"><span class="wc-kicker">${this.esc(section.kicker || `0${index + 1}`)}</span><h2>${this.esc(sectionTitle)}</h2><p>${this.esc(section.body || "Everything your audience needs, presented with clarity and care.")}</p></div>
        <div class="wc-section-card">${imageMarkup}<strong>${this.esc(section.cardTitle || "A better way forward")}</strong><span>${this.esc(section.cardBody || "Simple, focused, and ready to grow with you.")}</span></div>
      </article>`;
    }).join("") : `
      <article id="features" class="wc-section wc-muted"><div class="wc-section-copy"><span class="wc-kicker">01</span><h2>Make every interaction count.</h2><p>Turn complex ideas into a clear experience with purposeful structure and content that moves people forward.</p></div><div class="wc-section-card"><strong>Built for clarity</strong><span>Simple patterns, thoughtful details, and a strong point of view.</span></div></article>
      <article id="about" class="wc-section"><div class="wc-section-copy"><span class="wc-kicker">02</span><h2>Ready for the next chapter.</h2><p>Give your product a foundation that can evolve without losing its character.</p></div><div class="wc-section-card"><strong>Designed to scale</strong><span>From first impression to lasting relationship.</span></div></article>`;

    const galleryMarkup = gallery.length ? `<section class="wc-gallery" id="gallery">
      <header><span class="wc-kicker">Explore the collection</span><h2>Made for your kind of moment.</h2></header>
      <div class="wc-gallery-grid">${gallery.map((item, index) => {
        const image = this.safeImageUrl(item.imageUrl);
        return `<article class="wc-gallery-card" style="--delay:${index * 100}ms">${image ? `<img src="${this.esc(image)}" alt="${this.esc(item.title || "Collection image")}" loading="lazy">` : `<div class="wc-gallery-placeholder"></div>`}<div><h3>${this.esc(item.title || "Discover more")}</h3><p>${this.esc(item.description || "")}</p></div></article>`;
      }).join("")}</div>
    </section>` : "";

    const list = <T,>(value: unknown, max: number): T[] => (Array.isArray(value) ? (value.slice(0, max) as T[]) : []);
    const stats = list<StatItem>(properties.stats, 4).filter((item) => item && (item.value || item.label));
    const tiers = list<PriceTier>(properties.pricing, 3).filter((item) => item && item.name);
    const quotes = list<Testimonial>(properties.testimonials, 3).filter((item) => item && item.quote);
    const faqs = list<FaqItem>(properties.faq, 6).filter((item) => item && item.question);
    const footerLinks = list<PageLink>(properties.footerLinks, 6);
    const heroCentered = properties.heroLayout === "CENTERED";
    const eyebrow = this.esc(properties.eyebrow || properties.brand || "Your Brand");
    const secondaryCta = properties.secondaryCtaLabel ? `<a class="wc-cta wc-ghost" href="#features">${this.esc(properties.secondaryCtaLabel)}</a>` : "";

    const statsMarkup = stats.length ? `<section class="wc-stats" id="stats" aria-label="Key figures">${stats.map((item, index) =>
      `<div class="wc-stat" style="--delay:${index * 80}ms"><strong>${this.esc(item.value)}</strong><span>${this.esc(item.label)}</span></div>`).join("")}</section>` : "";

    const pricingMarkup = tiers.length ? `<section class="wc-block" id="pricing"><header><span class="wc-kicker">Pricing</span><h2>${this.esc(properties.pricingTitle || "Plans that grow with you")}</h2></header><div class="wc-price-grid">${tiers.map((tier, index) => {
      const features = list<unknown>(tier.features, 6).map((feature) => `<li>${this.esc(feature)}</li>`).join("");
      return `<article class="wc-price-card${tier.highlighted === true ? " wc-featured" : ""}" style="--delay:${index * 90}ms"><h3>${this.esc(tier.name)}</h3><div class="wc-price">${this.esc(tier.price ?? "")}${tier.period ? `<small>${this.esc(tier.period)}</small>` : ""}</div><ul>${features}</ul><a class="wc-cta" href="#contact">${this.esc(tier.ctaLabel || cta)}</a></article>`;
    }).join("")}</div></section>` : "";

    const quotesMarkup = quotes.length ? `<section class="wc-block" id="testimonials"><header><span class="wc-kicker">Loved by customers</span><h2>${this.esc(properties.testimonialsTitle || "What people are saying")}</h2></header><div class="wc-quote-grid">${quotes.map((item, index) =>
      `<figure class="wc-quote" style="--delay:${index * 90}ms"><blockquote>${this.esc(item.quote)}</blockquote><figcaption><b>${this.esc(item.author || "Customer")}</b>${item.role ? `<span>${this.esc(item.role)}</span>` : ""}</figcaption></figure>`).join("")}</div></section>` : "";

    const faqMarkup = faqs.length ? `<section class="wc-block wc-faq" id="faq"><header><span class="wc-kicker">FAQ</span><h2>${this.esc(properties.faqTitle || "Questions, answered")}</h2></header>${faqs.map((item) =>
      `<details><summary>${this.esc(item.question)}</summary><p>${this.esc(item.answer || "")}</p></details>`).join("")}</section>` : "";

    const footerNav = footerLinks.length ? `<nav class="wc-footer-links" aria-label="Footer">${footerLinks.map((link) =>
      `<a href="${this.esc(this.safePageLink(link.href))}">${this.esc(link.label || "More")}</a>`).join("")}</nav>` : "";
    const footerNote = this.esc(properties.footerNote || "");

    return `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>
      *{box-sizing:border-box}html{scroll-behavior:smooth}body{margin:0;background:${pageBackground};${backgroundPattern === "GRID" ? "background-size:28px 28px,28px 28px,auto;" : backgroundPattern === "DOTS" ? "background-size:18px 18px,auto;" : ""}color:#172033;font:15px/1.55 ${font}}
      a{text-decoration:none;color:inherit}.wc-page{max-width:1180px;min-height:100vh;margin:auto;overflow:hidden;background:${hasPattern ? "transparent" : background};padding:0 20px}
      .wc-nav{position:sticky;top:0;z-index:2;height:70px;padding:0 5%;display:flex;align-items:center;border:1px solid #ffffffa8;border-radius:0 0 18px 18px;background:${glass ? surface : `${background}ef`};backdrop-filter:blur(18px);box-shadow:0 10px 35px #17203312}
      .wc-brand{font-weight:850;font-size:18px;letter-spacing:-.05em;margin-right:auto}.wc-links{display:flex;gap:24px;color:#58657a;font-size:12px}.wc-links a:hover{color:${primary}}
      .wc-cta{display:inline-block;background:${primary};color:white;padding:11px 17px;border-radius:${radius};font-weight:800;font-size:12px;margin-left:20px;box-shadow:0 9px 22px ${primary}38;transition:transform .2s,box-shadow .2s}.wc-cta:hover{transform:translateY(-2px);box-shadow:0 14px 28px ${primary}55}
      .wc-hero{padding:76px 5% 62px;display:grid;grid-template-columns:1fr .95fr;gap:34px;align-items:center}.wc-hero-copy{padding:clamp(25px,5vw,46px);border:1px solid #ffffffb8;border-radius:28px;background:${glass ? surface : "transparent"};backdrop-filter:${glass ? "blur(20px)" : "none"};box-shadow:${glass ? "0 25px 70px #17203322" : "none"};animation:wc-rise .65s cubic-bezier(.2,.8,.2,1) both}
      .wc-kicker{color:${primary};font-size:10px;font-weight:850;letter-spacing:.16em;text-transform:uppercase}.wc-hero h1{font-size:clamp(35px,5vw,68px);line-height:1.02;letter-spacing:-.07em;margin:13px 0 17px}.wc-hero p{color:#58657a;max-width:450px;font-size:15px}.wc-hero .wc-cta{margin:15px 0 0}
      .wc-visual{min-height:340px;border-radius:28px;background:${heroImage ? `linear-gradient(160deg,#17203310,#17203344),url('${this.cssUrl(heroImage)}') center/cover` : `radial-gradient(circle at 30% 25%,#ffffff88,transparent 35%),linear-gradient(135deg,${primary},#b9a8ff)`};border:1px solid #ffffffa8;box-shadow:0 26px 56px #17203335;position:relative;animation:wc-float 6s ease-in-out infinite,wc-rise .7s .08s both}
      .wc-visual:after{content:"";position:absolute;inset:14px;border:1px solid #ffffff9c;border-radius:20px;pointer-events:none}
      .wc-sections{padding:0 5%}.wc-section{display:grid;grid-template-columns:1fr 1fr;gap:34px;align-items:center;margin:15px 0;padding:clamp(25px,5vw,48px);border:1px solid #ffffffa8;border-radius:24px;background:${glass ? surface : "transparent"};backdrop-filter:${glass ? "blur(16px)" : "none"}}.wc-muted{background:${glass ? "rgba(255,255,255,.72)" : "#ffffffb8"}}
      .wc-section h2{font-size:clamp(24px,3vw,34px);line-height:1.08;letter-spacing:-.055em;margin:9px 0 12px}.wc-section p{color:#58657a;max-width:470px}.wc-section-card{overflow:hidden;padding:0 0 22px;border-radius:18px;background:${glass ? "rgba(255,255,255,.72)" : "#fff"};border:1px solid #ffffffd9;box-shadow:0 18px 38px #17203314;transition:transform .25s,box-shadow .25s}.wc-section-card:hover{transform:translateY(-5px);box-shadow:0 25px 45px #17203322}.wc-section-card strong,.wc-section-card span{display:block;margin-left:22px;margin-right:22px}.wc-section-card strong{font-size:16px;margin-top:18px;margin-bottom:6px}.wc-section-card span{color:#68758a;font-size:12px}.wc-section-image{display:block;width:100%;height:190px;object-fit:cover}
      .wc-gallery{padding:56px 5%}.wc-gallery>header{margin-bottom:20px}.wc-gallery h2{font-size:clamp(26px,4vw,40px);letter-spacing:-.06em;margin:8px 0}.wc-gallery-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px}.wc-gallery-card{overflow:hidden;border:1px solid #ffffffc9;border-radius:20px;background:${glass ? surface : "#fff"};box-shadow:0 18px 40px #17203318;transition:transform .25s}.wc-gallery-card:hover{transform:translateY(-5px)}      .wc-gallery-card img,.wc-gallery-placeholder{width:100%;height:205px;object-fit:cover;display:block;background:linear-gradient(135deg,${primary},#f8f8f8)}.wc-gallery-card img,.wc-section-image{transition:transform .75s cubic-bezier(.2,.8,.2,1)}.wc-gallery-card:hover img,.wc-section-card:hover .wc-section-image{transform:scale(1.06)}.wc-gallery-card>div:last-child{padding:16px}.wc-gallery-card h3{margin:0 0 5px;font-size:15px}.wc-gallery-card p{margin:0;color:#68758a;font-size:12px}
      .wc-footer{margin:30px 5% 0;padding:24px 3%;border-top:1px solid #ffffffad;color:#58657a;font-size:11px;display:flex;justify-content:space-between;gap:14px;background:${glass ? "rgba(255,255,255,.72)" : "transparent"};border-radius:16px 16px 0 0}
      .wc-page.editorial .wc-hero-copy{border-radius:3px;background:#fffefa;box-shadow:none}.wc-page.editorial .wc-visual{border-radius:3px;box-shadow:none}.wc-page.editorial .wc-section{border:0;border-top:1px solid #c9c1b4;border-radius:0;background:transparent;backdrop-filter:none;box-shadow:none}.wc-page.editorial .wc-gallery-card{border-radius:3px;box-shadow:none}
      .wc-page.brutalist .wc-nav,.wc-page.brutalist .wc-hero-copy,.wc-page.brutalist .wc-section,.wc-page.brutalist .wc-gallery-card{border:2px solid #171717;border-radius:0;background:#fff;box-shadow:6px 6px 0 #171717}.wc-page.brutalist .wc-hero h1{text-transform:uppercase;font-weight:900;letter-spacing:-.08em}.wc-page.brutalist .wc-cta{border-radius:0;box-shadow:4px 4px 0 #171717}.wc-page.brutalist .wc-visual{border:2px solid #171717;border-radius:0;box-shadow:8px 8px 0 #171717}
      .wc-page.aurora .wc-hero-copy{background:linear-gradient(145deg,#fffefa,#ffffffd8,${primary}18);box-shadow:0 25px 70px ${primary}22}.wc-page.aurora .wc-nav,.wc-page.aurora .wc-section,.wc-page.aurora .wc-gallery-card{background:linear-gradient(145deg,#ffffffed,${primary}0d);backdrop-filter:blur(18px)}.wc-page.aurora .wc-visual{box-shadow:0 28px 80px ${primary}44}
      .wc-ghost{background:transparent;color:${primary};border:1.5px solid ${primary};box-shadow:none;margin-left:10px}.wc-hero .wc-ghost{margin:15px 0 0 10px}
      .wc-page.hero-centered .wc-hero{grid-template-columns:1fr;text-align:center}.wc-page.hero-centered .wc-hero p{margin-inline:auto}.wc-page.hero-centered .wc-visual{min-height:280px}
      .wc-section.wc-reverse .wc-section-card{order:-1}.wc-section.wc-centered{grid-template-columns:1fr;text-align:center}.wc-section.wc-centered p{margin-inline:auto}.wc-section.wc-centered .wc-section-card{max-width:520px;margin:6px auto 0;width:100%}
      .wc-stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:14px;margin:8px 5% 20px}.wc-stat{padding:22px 18px;border-radius:20px;background:${glass ? surface : "#ffffffd0"};border:1px solid #ffffffc9;box-shadow:0 14px 34px #17203312;text-align:center}.wc-stat strong{display:block;font-size:clamp(26px,4vw,40px);letter-spacing:-.05em;color:${primary}}.wc-stat span{color:#68758a;font-size:12px}
      .wc-block{padding:48px 5%}.wc-block>header{margin-bottom:22px}.wc-block h2{font-size:clamp(26px,4vw,40px);letter-spacing:-.06em;margin:8px 0}
      .wc-price-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:16px;align-items:stretch}.wc-price-card{display:flex;flex-direction:column;gap:12px;padding:26px;border-radius:22px;background:${glass ? surface : "#fff"};border:1px solid #ffffffd9;box-shadow:0 18px 40px #17203314}.wc-price-card h3{margin:0;font-size:15px}.wc-price{font-size:38px;font-weight:850;letter-spacing:-.06em}.wc-price small{font-size:12px;font-weight:600;color:#68758a;letter-spacing:0;margin-left:4px}.wc-price-card ul{margin:0 0 6px;padding:0;list-style:none;display:grid;gap:8px;color:#58657a;font-size:13px;flex:1}.wc-price-card li:before{content:"✓";color:${primary};font-weight:800;margin-right:8px}.wc-price-card .wc-cta{margin:0;text-align:center}.wc-price-card.wc-featured{border:2px solid ${primary};box-shadow:0 26px 60px ${primary}30;transform:translateY(-6px)}
      .wc-quote-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:16px}.wc-quote{margin:0;padding:26px;border-radius:22px;background:${glass ? surface : "#fff"};border:1px solid #ffffffd9;box-shadow:0 18px 40px #17203314}.wc-quote blockquote{margin:0 0 16px;font-size:16px;line-height:1.5;letter-spacing:-.02em}.wc-quote figcaption b,.wc-quote figcaption span{display:block}.wc-quote figcaption span{color:#68758a;font-size:12px}
      .wc-faq details{border-bottom:1px solid #17203322;padding:16px 4px}.wc-faq summary{cursor:pointer;font-weight:700;font-size:15px;list-style:none;display:flex;justify-content:space-between;gap:12px}.wc-faq summary::-webkit-details-marker{display:none}.wc-faq summary:after{content:"+";color:${primary};font-size:20px;line-height:1}.wc-faq details[open] summary:after{content:"–"}.wc-faq p{margin:10px 0 0;color:#58657a;max-width:70ch}
      .wc-footer-links{display:flex;flex-wrap:wrap;gap:16px}.wc-footer-links a:hover{color:${primary}}
      .wc-reveal{opacity:0;translate:0 18px;transition:opacity .6s ease,translate .6s cubic-bezier(.2,.8,.2,1);transition-delay:var(--delay,0ms)}.wc-reveal.wc-visible{opacity:1;translate:0 0}
      @keyframes wc-rise{from{opacity:0;transform:translateY(16px)}to{opacity:1;transform:none}}@keyframes wc-float{0%,100%{translate:0 0}50%{translate:0 -8px}}@media(prefers-reduced-motion:reduce){*,*:before,*:after{scroll-behavior:auto!important;animation-duration:.01ms!important;animation-iteration-count:1!important;transition-duration:.01ms!important}}
      @media(prefers-reduced-motion:reduce){.wc-reveal{opacity:1;translate:0 0!important;transition:none!important}}
      @media(max-width:700px){.wc-price-card.wc-featured{transform:none}.wc-page{padding:0 10px}.wc-links{display:none}.wc-hero,.wc-section{grid-template-columns:1fr}.wc-hero{padding-top:35px}.wc-visual{min-height:220px}.wc-gallery-grid{grid-template-columns:1fr}.wc-gallery{padding-top:35px}.wc-section{padding:24px}.wc-footer{flex-direction:column}}
    </style></head><body><div class="wc-page ${styleClass}${heroCentered ? " hero-centered" : ""}">
      <nav class="wc-nav"><div class="wc-brand">${brand}</div><div class="wc-links">${links.map((link) => `<a href="${this.esc(this.safePageLink(link.href))}">${this.esc(link.label || "Explore")}</a>`).join("")}</div><a class="wc-cta" href="#contact">${cta}</a></nav>
      <header class="wc-hero"><div class="wc-hero-copy"><span class="wc-kicker">${eyebrow}</span><h1>${title}</h1><p>${subtitle}</p><a class="wc-cta" href="#${gallery.length ? "gallery" : "features"}">${cta}</a>${secondaryCta}</div><div class="wc-visual" role="img" aria-label="${this.esc(`${brand} featured visual`)}"></div></header>
      ${statsMarkup}<main class="wc-sections">${sectionMarkup}</main>${galleryMarkup}${pricingMarkup}${quotesMarkup}${faqMarkup}
      <footer class="wc-footer" id="contact"><span>${footerNote || `Discover ${brand}`}</span>${footerNav}<a href="#features">Back to the story ↑</a></footer>
    </div><script>
      if("IntersectionObserver" in window){const revealObserver=new IntersectionObserver(entries=>entries.forEach(entry=>{if(entry.isIntersecting){entry.target.classList.add("wc-visible");revealObserver.unobserve(entry.target)}}),{threshold:.12});document.querySelectorAll(".wc-section,.wc-gallery-card,.wc-stat,.wc-price-card,.wc-quote").forEach(element=>{element.classList.add("wc-reveal");revealObserver.observe(element)})}
    </script></body></html>`;
  }

  private safePageLink(value: unknown): string {
    if (typeof value !== "string") return "#features";
    if (/^#[a-zA-Z0-9_-]+$/.test(value)) return value;
    if (/^\/(?!\/)[a-zA-Z0-9_/?#=&.-]*$/.test(value)) return value;
    return "#features";
  }

  /** Make a URL safe inside a CSS url('...') token: encode quotes, parentheses, backslashes and spaces. */
  private cssUrl(url: string): string {
    return url.replace(/['"()\\\s<>]/g, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase().padStart(2, "0")}`);
  }

  private safeImageUrl(value: unknown): string {
    if (typeof value !== "string") return "";
    try {
      const url = new URL(value);
      return url.protocol === "https:" && url.hostname === "images.unsplash.com" ? url.toString() : "";
    } catch {
      return "";
    }
  }
}
