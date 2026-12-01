import type { CustomSection } from "./types";

/**
 * The runtime guard of special sections (defence behind the typed check): everything the section
 * shows must be its own content. Text: one of its content words (any language), or no words at all
 * (numbers, punctuation, a price). Links: one of its content links, or a page, anchor, phone or mail
 * of this site. Words people hear (aria-label, alt, title) likewise. Used on the prerendered HTML
 * (entry-server: a violation fails the build) and on the live page after every change (Custom.tsx:
 * a violation swaps in the standard fallback). Kept small: it ships with special sections only.
 */
export interface Allowed {
  texts: Set<string>;
  hrefs: Set<string>;
}

/** Text with no words: digits, punctuation, symbols, spaces, and a currency name. */
const NO_WORDS = /^[\p{N}\p{P}\p{S}\s]*(?:(?:Birr|ብር)[\p{N}\p{P}\p{S}\s]*)?$/u;
/** Links the code may write itself: same page, this site's pages (never "//"), phone, mail. */
const OWN_HREF = /^(#[\w-]*|\/(?!\/)[\w\-/]*(#[\w-]*)?|tel:\+?[\d\s-]+|mailto:[\w.+-]+@[\w-]+(\.[\w-]+)+)$/;
const SPOKEN = ["aria-label", "alt", "title", "placeholder", "aria-description", "aria-roledescription", "aria-valuetext"];

/** The words and links a section may show, from its content (links as the site writes them). */
export function allowedFor(section: Pick<CustomSection, "content">, hrefOf: (href: string) => string): Allowed {
  const texts = new Set<string>();
  const hrefs = new Set<string>();
  const walk = (v: unknown): void => {
    if (Array.isArray(v)) return v.forEach(walk);
    if (!v || typeof v !== "object") return;
    const o = v as Record<string, unknown>;
    const keys = Object.keys(o);
    if (keys.length && keys.every((k) => (k === "en" || k === "am") && typeof o[k] === "string")) {
      for (const k of keys) texts.add((o[k] as string).trim());
      return;
    }
    if (typeof o.href === "string" && o.label) hrefs.add(hrefOf(o.href));
    Object.values(o).forEach(walk);
  };
  walk(section.content);
  return { texts, hrefs };
}

export const textAllowed = (text: string, allowed: Allowed) => {
  const t = text.trim();
  return !t || NO_WORDS.test(t) || allowed.texts.has(t);
};
export const hrefAllowed = (href: string, allowed: Allowed) => allowed.hrefs.has(href) || OWN_HREF.test(href);

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'", "#x27": "'", nbsp: " " };
const decode = (s: string) => s.replace(/&(amp|lt|gt|quot|#39|#x27|nbsp);/g, (_, e: string) => ENTITIES[e] ?? "").replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Number(n)));

/** What in a section's prerendered HTML isn't its content (empty when all is). */
export function htmlViolations(html: string, allowed: Allowed): string[] {
  const out: string[] = [];
  const clean = html.replace(/<!--[^]*?-->/g, "<>");
  for (const part of clean.split(/<[^>]*>/)) if (!textAllowed(decode(part), allowed)) out.push(`text "${decode(part).trim().slice(0, 60)}"`);
  for (const m of clean.matchAll(/\s(href|aria-label|alt|title|placeholder|aria-description|aria-roledescription|aria-valuetext)="([^"]*)"/g)) {
    const value = decode(m[2]!);
    if (m[1] === "href" ? !hrefAllowed(value, allowed) : !textAllowed(value, allowed)) out.push(`${m[1]}="${value.slice(0, 60)}"`);
  }
  return out;
}

/** The same check on the live section. */
export function domViolations(root: Element, allowed: Allowed): string[] {
  const out: string[] = [];
  const walker = root.ownerDocument.createTreeWalker(root, 4 /* NodeFilter.SHOW_TEXT */);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) if (!textAllowed(n.nodeValue ?? "", allowed)) out.push(`text "${(n.nodeValue ?? "").trim().slice(0, 60)}"`);
  for (const el of root.querySelectorAll("[href],[aria-label],[alt],[title],[placeholder],[aria-description],[aria-roledescription],[aria-valuetext]")) {
    const href = el.getAttribute("href");
    if (href !== null && !hrefAllowed(href, allowed)) out.push(`href="${href.slice(0, 60)}"`);
    for (const a of SPOKEN) {
      const v = el.getAttribute(a);
      if (v !== null && !textAllowed(v, allowed)) out.push(`${a}="${v.slice(0, 60)}"`);
    }
  }
  return out;
}
