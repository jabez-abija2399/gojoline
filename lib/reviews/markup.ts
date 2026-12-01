import { htmlTags, type ScanIssue } from "@/lib/publish/scan";

/** Microdata and RDFa: the template never writes them (only Open Graph's <meta property="og:…">). */
const MARKUP_ATTRS = new Set(["itemprop", "itemtype", "itemscope", "itemid", "itemref", "typeof", "property", "vocab", "prefix", "resource"]);
const REVIEWISH = /review|rating/i;

/** Every key and string value of a JSON document (escapes already decoded by the parser). */
function strings(v: unknown, out: string[] = []): string[] {
  if (typeof v === "string") out.push(v);
  else if (Array.isArray(v)) v.forEach((x) => strings(x, out));
  else if (v && typeof v === "object")
    for (const [k, x] of Object.entries(v)) {
      out.push(k);
      strings(x, out);
    }
  return out;
}

/** "menu/index.html" → "/menu". */
const pageOf = (path: string) => `/${path.replace(/(^|\/)index\.html$/, "")}`;

/**
 * No built page may tell search engines about reviews or ratings (DECISIONS 2026-12-01): the owner
 * chooses which reviews show, so marking them up would be self-serving review data (not eligible
 * for rich results, and a manual-action risk for every site on our shared domain). Fails closed:
 * - any microdata or RDFa attribute is refused (only <meta property="og:…|twitter:…"> passes);
 * - every inline script other than the page's own hydration data is read as structured data, and
 *   refused when anything in it (a key, a value, a @context alias, @reverse) mentions a review or
 *   a rating, or when it isn't JSON and does.
 * Tags are read as a browser reads them (lib/publish/scan.ts htmlTags), so review words shown as
 * text never count, and each issue says the page and section it is in.
 */
export function reviewMarkupIssues(files: { path: string; data: Buffer }[]): ScanIssue[] {
  const issues: ScanIssue[] = [];
  for (const f of files) {
    if (!f.path.endsWith(".html")) continue;
    const page = pageOf(f.path);
    for (const tag of htmlTags(f.data.toString("utf8"))) {
      const add = (detail: string) => issues.push({ file: f.path, rule: "review-markup", detail: detail.slice(0, 160), page, ...(tag.section !== undefined ? { section: tag.section } : {}) });
      for (const [name, value] of tag.attrs) {
        if (!MARKUP_ATTRS.has(name)) continue;
        const og = name === "property" && tag.name === "meta" && /^(og|twitter):/.test(value.trim().toLowerCase()) && !REVIEWISH.test(value);
        if (!og) add(`<${tag.name} ${name}="${value.slice(0, 60)}">`);
      }
      if (tag.name !== "script" || tag.text === undefined || tag.attrs.some(([a]) => a === "src")) continue;
      const attr = (a: string) => tag.attrs.find(([n]) => n === a)?.[1]?.trim().toLowerCase();
      if (attr("type") === "application/json" && attr("id") === "site-data") continue;
      let found = REVIEWISH.test(tag.text);
      if (!found) {
        try {
          found = strings(JSON.parse(tag.text)).some((s) => REVIEWISH.test(s));
        } catch {
          // Not JSON and no review words: nothing a search engine reads as reviews (the site scan refuses inline scripts anyway).
        }
      }
      if (found) add(`structured data about reviews or ratings (${attr("type") ?? "no type"})`);
    }
  }
  return issues;
}
