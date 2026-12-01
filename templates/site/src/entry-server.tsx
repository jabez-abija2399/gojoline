import { renderToString } from "react-dom/server";
import { App } from "./App";
import { localePath, parsePath, t } from "./lib/i18n";
import { headingFontFile, styleString, themeVariables } from "./lib/theme";
import type { Lang, Site } from "./lib/types";
import { publishMeta, seoMeta } from "./lib/meta";
import { withBase } from "./lib/base";
import { withItemKeys } from "./lib/items";
import { site as source } from "./site";
import { allPages, findBuiltPage, type BuiltPage } from "./lib/details";
import { bookingOn } from "./lib/booking";
import { prepareCustom } from "./lib/custom";
import { bakedLive } from "./lib/live";
import { reviewsForPage } from "./lib/reviews";
import { allowedFor, htmlViolations } from "./lib/custom-guard";
import { siteHref } from "./lib/context";

/** The site as pages render it: every priced item carries its stable key (lib/items.ts) for "sold out". */
const site = withItemKeys(source);

export interface RenderedPage {
  url: string;
  lang: Lang;
  html: string;
  head: string;
  htmlAttrs: { lang: string; style: string };
  /** Not for search engines or the sitemap (the order tracking page, the booking page). */
  noindex?: boolean;
  /** Which page's own chunks and early request its HTML preloads (scripts/prerender.mjs). */
  preload?: "order" | "booking";
}

/** The Data API's origin (the order and booking pages connect to it early), or null. */
export function dataApiOrigin(): string | null {
  try {
    return publishMeta.dataApiUrl ? new URL(publishMeta.dataApiUrl).origin : null;
  } catch {
    return null;
  }
}

/**
 * The booking page's first request, as its own tiny script (like the order page's): it asks for
 * the booking in the link while the page's main script is still loading; the secret goes in a
 * header. Null without a Data API or without a booking section.
 */
export function bookingEarlyScript(): string | null {
  const { dataApiUrl, siteId, siteKey } = publishMeta;
  if (!dataApiUrl || !siteId || !siteKey || !bookingOn(site)) return null;
  const api = JSON.stringify(`${dataApiUrl}/api/public/sites/${siteId}/bookings/`);
  return `(function(){try{var p=new URLSearchParams(location.hash.slice(1)),n=(p.get("n")||"").toUpperCase(),t=p.get("t")||"";if(/^B-\\d{4,6}$/.test(n)&&/^[\\w-]{43}$/.test(t))window.__gojoBooking={n:n,r:fetch(${api}+n,{headers:{"X-Site-Key":${JSON.stringify(siteKey)},"X-Booking-Token":t},cache:"no-store"}).catch(function(){return null})}}catch(e){}})();\n`;
}

/**
 * The order page's first request, as its own tiny script (sites' CSP allows no inline scripts): it
 * asks for the order in the link while the page's main script is still loading. The secret goes in
 * a header, never the address. Null without a Data API (previews and demos).
 */
export function orderEarlyScript(): string | null {
  const { dataApiUrl, siteId, siteKey } = publishMeta;
  if (!dataApiUrl || !siteId || !siteKey) return null;
  const api = JSON.stringify(`${dataApiUrl}/api/public/sites/${siteId}/orders/`);
  return `(function(){try{var p=new URLSearchParams(location.hash.slice(1)),n=(p.get("n")||"").toUpperCase(),t=p.get("t")||"";if(/^[A-Z]-\\d{4}$/.test(n)&&/^[\\w-]{43}$/.test(t))window.__gojoOrder={n:n,r:fetch(${api}+n,{headers:{"X-Site-Key":${JSON.stringify(siteKey)},"X-Order-Token":t},cache:"no-store"}).catch(function(){return null})}}catch(e){}})();\n`;
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

/**
 * A special section shows only its own content (lib/custom-guard.ts): anything else in its
 * prerendered HTML stops the build, with what it showed, for the writer to fix.
 */
function checkCustomOutput(page: BuiltPage, html: string, lang: Lang) {
  for (const section of page.sections) {
    if (section.type !== "custom") continue;
    const start = html.indexOf(`data-custom="${section.id}"`);
    if (start === -1) continue;
    const end = html.indexOf("</section>", start);
    const problems = htmlViolations(html.slice(html.indexOf(">", start) + 1, end === -1 ? undefined : end), allowedFor(section, (h) => siteHref(h, lang, site), site.business));
    if (problems.length) throw new Error(`src/custom/${section.id}.tsx shows what isn't in its content on ${page.path} (${lang}): ${problems.slice(0, 3).join("; ")}. Show only text(content.x), formatPrice(...) and short numbers; links only from content, <BusinessLink> or this site's pages.`);
  }
}

/** Loads the site's custom sections before any page is rendered (scripts/prerender.mjs). */
export async function prepare(): Promise<void> {
  await prepareCustom(site.pages);
}

/** Every URL the site serves: each page in each language. */
export function routes(): string[] {
  return allPages(site).flatMap((p) => site.languages.map((l) => localePath(p.path, l, site)));
}

export function render(url: string): RenderedPage | null {
  const { lang, path } = parsePath(url, site);
  const page = findBuiltPage(site, path);
  if (!page) return null;
  const html = renderToString(<App site={site} page={page} lang={lang} />);
  checkCustomOutput(page, html, lang);
  const seo = seoMeta();
  // The owner's Google title and description (dashboard) lead on the home page; other pages keep theirs.
  const home = page.path === "/";
  const title = (home && t(seo.title, lang, site)) || (home ? t(site.name, lang, site) : `${t(page.title, lang, site)} · ${t(site.name, lang, site)}`);
  const description = (home && t(seo.description, lang, site)) || t(page.description ?? site.tagline, lang, site);
  const base = siteUrl();
  // The owner's share picture, else this page's (or the home page's) hero photo: what Telegram shows.
  const picture = shareImage(page, lang, seo.image);
  const image = picture && base ? `${base}${withBase(picture.src)}` : "";
  const canonical = base ? `${base}${localePath(page.path, lang, site)}` : "";
  const alternates = site.languages
    .map((l) => (base ? `<link rel="alternate" hreflang="${l}" href="${base}${localePath(page.path, l, site)}">` : ""))
    .join("");
  const head = [
    `<title>${escapeHtml(title)}</title>`,
    page.track || page.myBooking ? `<meta name="robots" content="noindex">` : "",
    description ? `<meta name="description" content="${escapeHtml(description)}">` : "",
    `<meta property="og:title" content="${escapeHtml(title)}">`,
    description ? `<meta property="og:description" content="${escapeHtml(description)}">` : "",
    `<meta property="og:type" content="website">`,
    `<meta property="og:site_name" content="${escapeHtml(t(site.name, lang, site))}">`,
    `<meta property="og:locale" content="${OG_LOCALE[lang]}">`,
    ...site.languages.filter((l) => l !== lang).map((l) => `<meta property="og:locale:alternate" content="${OG_LOCALE[l]}">`),
    canonical ? `<meta property="og:url" content="${escapeHtml(canonical)}">` : "",
    image ? `<meta property="og:image" content="${escapeHtml(image)}">` : "",
    image && picture?.alt ? `<meta property="og:image:alt" content="${escapeHtml(picture.alt)}">` : "",
    `<meta name="twitter:card" content="${image ? "summary_large_image" : "summary"}">`,
    `<meta name="twitter:title" content="${escapeHtml(title)}">`,
    description ? `<meta name="twitter:description" content="${escapeHtml(description)}">` : "",
    image ? `<meta name="twitter:image" content="${escapeHtml(image)}">` : "",
    seo.icon ? `<link rel="icon" href="${escapeHtml(withBase(seo.icon))}">` : "",
    canonical ? `<link rel="canonical" href="${canonical}">` : "",
    alternates,
    `<meta name="theme-color" content="${escapeHtml(site.theme.primary)}">`,
    page.path === "/" ? `<script type="application/ld+json">${jsonLd(lang, base)}</script>` : "",
    // The page's own content for the browser to pick up (hydration): the script bundle no
    // longer carries the whole site. Not executed; "<" is escaped so it can't close the tag.
    // With it, the owner's details as they were at publish (`live`), so the page script never carries them.
    `<script type="application/json" id="site-data">${JSON.stringify({ ...reviewsForPage(pageData(page.path, lang), lang), live: bakedLive() }).replace(/</g, "\\u003c")}</script>`,
    // One font preload per page: Ge'ez for Amharic, the heading font otherwise.
    lang === "am"
      ? `<link rel="preload" href="${withBase("/fonts/noto-sans-ethiopic-core.woff2")}" as="font" type="font/woff2" crossorigin>`
      : `<link rel="preload" href="${withBase(`/fonts/${headingFontFile[site.theme.font]}`)}" as="font" type="font/woff2" crossorigin>`,
  ]
    .filter(Boolean)
    .join("\n    ");
  return {
    url,
    lang,
    html,
    head,
    htmlAttrs: { lang, style: styleString(themeVariables(site.theme, lang)) },
    ...(page.track ? { noindex: true, preload: "order" as const } : {}),
    ...(page.myBooking ? { noindex: true, preload: "booking" as const } : {}),
  };
}

const OG_LOCALE: Record<Lang, string> = { en: "en_US", am: "am_ET" };

/** A photo for link previews: the owner's choice, else the first hero photo of this page or the home page. */
export function shareImage(page: BuiltPage, lang: Lang, chosen?: string): { src: string; alt: string } | null {
  if (chosen) return { src: chosen, alt: "" };
  // A card's page shares its own photo: the project, the room, the product.
  const own = page.detail?.item.image;
  if (own?.src && /^\/(images|stock)\/[\w.-]+$/.test(own.src)) return { src: own.src, alt: t(own.alt, lang, site) };
  const home = site.pages.find((p) => p.path === "/");
  for (const p of [page, home]) {
    const hero = p?.sections.find((s) => s.type === "hero");
    const img = hero?.type === "hero" ? hero.image : undefined;
    if (img?.src && /^\/(images|stock)\/[\w.-]+$/.test(img.src)) return { src: img.src, alt: t(img.alt, lang, site) };
  }
  return null;
}

/**
 * Gojoline refuses any search-engine data that mentions reviews or ratings (the owner chooses which
 * reviews show, so they are never marked up); a tagline like "Top-rated coffee" is left out of it.
 */
const REVIEW_WORDS = /review|rating/i;
const plain = (v: string | undefined) => (v && !REVIEW_WORDS.test(v) ? v : undefined);

/** schema.org LocalBusiness data for search engines (only facts the owner gave; never reviews or ratings). */
function jsonLd(lang: Lang, base: string | undefined): string {
  const b = site.business;
  const fields: Record<string, string | undefined> = {
    name: t(site.name, lang, site),
    description: site.tagline ? t(site.tagline, lang, site) : undefined,
    url: base,
    telephone: b.phone,
    email: b.email,
    address: b.address ? t(b.address, lang, site) : undefined,
  };
  const data: Record<string, unknown> = { "@context": "https://schema.org", "@type": "LocalBusiness" };
  for (const [k, v] of Object.entries(fields)) if (plain(v)) data[k] = v;
  // Escape "<" so the JSON can never close the script element.
  return JSON.stringify(data).replace(/</g, "\\u003c");
}

/**
 * The site with only this page's sections: other pages keep their path, title and menu label,
 * and the home page its opening hero (the header shows its main button on every page).
 */
export function pageData(path: string, lang?: Lang): Site {
  // A card's own page travels whole (with its card), since its source section isn't sent.
  const card = site.pages.some((p) => p.path === path) ? undefined : allPages(site).find((p) => p.path === path);
  const data: Site = {
    ...site,
    pages: [
      ...site.pages.map((p) => {
        if (p.path === path) return withSlugsOnly(p);
        const hero = p.path === "/" && p.sections[0]?.type === "hero" ? [p.sections[0]] : [];
        return { path: p.path, title: p.title, nav: p.nav, sections: hero };
      }),
      ...(card ? [card] : []),
    ],
  };
  return lang ? (onlyLanguage(data, lang) as Site) : data;
}

/** A list page needs only each card's slug to link to its page: the stories stay on their own pages. */
function withSlugsOnly(page: Site["pages"][number]): Site["pages"][number] {
  if (!page.sections.some((s) => s.type === "cards" && s.items.some((it) => it.detail))) return page;
  return {
    ...page,
    sections: page.sections.map((s) => (s.type === "cards" ? { ...s, items: s.items.map((it) => (it.detail ? { ...it, detail: { slug: it.detail.slug } } : it)) } : s)),
  };
}

/** Keeps one language of every text ({ en, am } → { am }): a page only shows its own language. */
function onlyLanguage(value: unknown, lang: Lang): unknown {
  if (Array.isArray(value)) return value.map((v) => onlyLanguage(v, lang));
  if (!value || typeof value !== "object") return value;
  const o = value as Record<string, unknown>;
  const keys = Object.keys(o);
  if (keys.length > 0 && keys.every((k) => k === "en" || k === "am") && keys.every((k) => typeof o[k] === "string")) {
    return o[lang] !== undefined ? { [lang]: o[lang] } : o;
  }
  return Object.fromEntries(keys.map((k) => [k, k === "languages" ? o[k] : onlyLanguage(o[k], lang)]));
}

/** Public URL of the published site (set at publish time), if any. */
export function siteUrl(): string | undefined {
  return publishMeta.url ?? source.meta?.url?.replace(/\/$/, "");
}

export { site };
