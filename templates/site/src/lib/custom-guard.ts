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

/**
 * Text with no words, an allowlist: digits, spaces, a short list of punctuation, currency signs
 * and arrows. Letter-like signs (Ⓐ, 🅰, flags, Ⅰ, ™) are not in it. Equal to WORDLESS in
 * scripts/custom-rules.ts (test/custom.test.tsx).
 */
export const WORDLESS = /^[0-9\u1369-\u137C\s.,:;·–—/()+%#&'!?\u1361-\u1368$€£×→←↑↓›‹»«…-]*$/u;
/** A price as formatPrice writes it ("1,350 Birr", "1,350 ብር", "$12.50"). */
const PRICE = /^(?:[\d,]+(?:\.\d+)? (?:Birr|ብር)|\$[\d,]+(?:\.\d+)?)$/;
/** A run of 6+ digits (phones, accounts) must come from content or the business details. Equal to LONG_NUMBER in scripts/custom-rules.ts. */
export const LONG_NUMBER = /[0-9\u1369-\u137C](?:[\s.,:/-]{0,3}[0-9\u1369-\u137C]){5,}/u;
/** Links the code may write itself: same page and this site's pages (never "//"). */
const OWN_HREF = /^(#[\w-]*|\/(?!\/)[\w\-/]*(#[\w-]*)?)$/;
const SPOKEN = ["aria-label", "alt", "title", "placeholder", "aria-description", "aria-roledescription", "aria-valuetext", "aria-keyshortcuts", "aria-braillelabel", "aria-brailleroledescription", "aria-placeholder"];

/** The words and links a section may show, from its content (links as the site writes them). */
export function allowedFor(section: Pick<CustomSection, "content">, hrefOf: (href: string) => string, business: { phone?: string; email?: string } = {}): Allowed {
  const texts = new Set<string>();
  const hrefs = new Set<string>();
  // The business's own phone and email (<BusinessLink>).
  if (business.phone) {
    texts.add(business.phone.trim());
    hrefs.add(`tel:${business.phone.replace(/[^\d+]/g, "")}`);
  }
  if (business.email) {
    texts.add(business.email.trim());
    hrefs.add(`mailto:${business.email}`);
  }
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
  return !t || allowed.texts.has(t) || PRICE.test(t) || (WORDLESS.test(t) && !LONG_NUMBER.test(t));
};
/**
 * Digits split across nodes (<b>0911</b><b>223</b>, "0911<!-- -->223") still read as one number:
 * the section's whole text, with its content words, prices and business details taken out, must
 * hold no long run. Returns the run when it does.
 */
export function longRun(parts: string[], allowed: Allowed): string | null {
  const whole = parts.map((p) => (p.trim() && (allowed.texts.has(p.trim()) || PRICE.test(p.trim())) ? "\u0000" : p)).join("");
  return LONG_NUMBER.exec(whole)?.[0] ?? null;
}

export const hrefAllowed = (href: string, allowed: Allowed) => allowed.hrefs.has(href) || OWN_HREF.test(href);

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'", "#x27": "'", nbsp: " " };
const decode = (s: string) => s.replace(/&(amp|lt|gt|quot|#39|#x27|nbsp);/g, (_, e: string) => ENTITIES[e] ?? "").replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Number(n)));

/** What in a section's prerendered HTML isn't its content (empty when all is). */
export function htmlViolations(html: string, allowed: Allowed): string[] {
  const out: string[] = [];
  const clean = html.replace(/<!--[^]*?-->/g, "<>");
  // A tag ends at its own ">", not at one inside a quoted value (Preact leaves ">" there unescaped).
  const parts = clean.split(/<(?:[^>"']|"[^"]*"|'[^']*')*>/).map(decode);
  for (const part of parts) if (!textAllowed(part, allowed)) out.push(`text "${part.trim().slice(0, 60)}"`);
  const run = longRun(parts, allowed);
  if (run) out.push(`number "${run.slice(0, 40)}"`);
  for (const m of clean.matchAll(/\s(href|aria-label|alt|title|placeholder|aria-description|aria-roledescription|aria-valuetext|aria-keyshortcuts|aria-braillelabel|aria-brailleroledescription|aria-placeholder)="([^"]*)"/g)) {
    const value = decode(m[2]!);
    if (m[1] === "href" ? !hrefAllowed(value, allowed) : !textAllowed(value, allowed)) out.push(`${m[1]}="${value.slice(0, 60)}"`);
  }
  return out;
}

/** The same check on the live section. */
export function domViolations(root: Element, allowed: Allowed): string[] {
  const out: string[] = [];
  const walker = root.ownerDocument.createTreeWalker(root, 4 /* NodeFilter.SHOW_TEXT */);
  const parts: string[] = [];
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    parts.push(n.nodeValue ?? "");
    if (!textAllowed(n.nodeValue ?? "", allowed)) out.push(`text "${(n.nodeValue ?? "").trim().slice(0, 60)}"`);
  }
  const run = longRun(parts, allowed);
  if (run) out.push(`number "${run.slice(0, 40)}"`);
  for (const el of root.querySelectorAll(["[href]", ...SPOKEN.map((a) => `[${a}]`)].join(","))) {
    const href = el.getAttribute("href");
    if (href !== null && !hrefAllowed(href, allowed)) out.push(`href="${href.slice(0, 60)}"`);
    for (const a of SPOKEN) {
      const v = el.getAttribute(a);
      if (v !== null && !textAllowed(v, allowed)) out.push(`${a}="${v.slice(0, 60)}"`);
    }
  }
  return out;
}
