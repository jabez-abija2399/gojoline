/**
 * Turns the React landing page's HTML into the script-light page: the same markup and styles,
 * without React and Next's scripts, plus one small script of our own.
 *
 * Anything unexpected throws `LiteHtmlError`; the caller then serves the full React page, so a
 * change in Next's or React's output can cost speed but never break the page.
 */

export class LiteHtmlError extends Error {}

/** Stands in for the per-request nonce in the cached HTML. */
export const NONCE_PLACEHOLDER = "__GOJO_NONCE__";
/** The last element of the page: first paint waits for it (see toLiteHtml). */
const END_MARK = "lite-end";

const fail = (why: string): never => {
  throw new LiteHtmlError(why);
};

/** Index just past the element that opens at `start` (a <div>, or `kind`), skipping script and style text. */
export function endOfDiv(html: string, start: number, kind: "div" | "svg" = "div"): number {
  const re = new RegExp(`<(\\/?)(${kind}|script|style)\\b[^>]*>`, "gi");
  re.lastIndex = start;
  let depth = 0;
  for (let m = re.exec(html); m; m = re.exec(html)) {
    const tag = m[2]!.toLowerCase();
    if (tag !== kind) {
      if (m[1]) continue;
      const end = html.toLowerCase().indexOf(`</${tag}>`, re.lastIndex);
      if (end < 0) fail(`unclosed <${tag}>`);
      re.lastIndex = end + tag.length + 3;
      continue;
    }
    depth += m[1] ? -1 : 1;
    if (depth === 0) return re.lastIndex;
  }
  return fail(`unclosed <${kind}>`);
}

/** Index of the `<!--/$-->` that closes the Suspense boundary whose content starts at `from`. */
function endOfBoundary(html: string, from: number): number {
  const re = /<!--(\$\??!?|\/\$)-->/g;
  re.lastIndex = from;
  let depth = 0;
  for (let m = re.exec(html); m; m = re.exec(html)) {
    if (m[1] === "/$") {
      if (depth === 0) return m.index;
      depth--;
    } else depth++;
  }
  return fail("unclosed Suspense boundary");
}

/**
 * Takes a streamed segment out of the page and returns its content. React wraps it in a hidden
 * `<div>`, or in a hidden `<svg>` when the content is SVG (a QR code's paths, an icon's shapes).
 */
function takeSegment(html: string, id: string): { html: string; content: string } {
  for (const [kind, open] of [
    ["div", `<div hidden id="${id}">`],
    ["svg", `<svg aria-hidden="true" style="display:none" id="${id}">`],
  ] as const) {
    const start = html.indexOf(open);
    if (start < 0) continue;
    const end = endOfDiv(html, start, kind);
    return { html: html.slice(0, start) + html.slice(end), content: html.slice(start + open.length, end - `</${kind}>`.length) };
  }
  return fail(`segment ${id} missing`);
}

/**
 * Puts each streamed Suspense boundary's content where React's inline scripts would have put it
 * ($RC completes a boundary, $RS fills a segment), in the order React runs them.
 */
export function resolveBoundaries(input: string): string {
  if (/\$R[RX]\(/.test(input)) fail("boundary with styles or an error");
  let html = input;
  const calls = [...input.matchAll(/\$R([CS])\("([^"]+)","([^"]+)"\)/g)];
  for (const [, kind, a, b] of calls) {
    if (kind === "C") {
      // $RC("B:n", "S:m"): the boundary's fallback is replaced with the segment's content.
      const seg = takeSegment(html, b!);
      html = seg.html;
      const tpl = `<template id="${a}"></template>`;
      const at = html.indexOf(tpl);
      if (at < 0) fail(`boundary ${a} missing`);
      const end = endOfBoundary(html, at + tpl.length);
      const pending = html.lastIndexOf("<!--$?-->", at) === at - 9;
      html = html.slice(0, pending ? at - 9 : at) + (pending ? "<!--$-->" : "") + seg.content + html.slice(end);
    } else {
      // $RS("S:n", "P:m"): a placeholder filled with a segment.
      const seg = takeSegment(html, a!);
      html = seg.html;
      const tpl = `<template id="${b}"></template>`;
      if (!html.includes(tpl)) fail(`placeholder ${b} missing`);
      html = html.replace(tpl, () => seg.content);
    }
  }
  if (/<template id="[BP]:|<div hidden id="S:|<svg aria-hidden="true" style="display:none" id="S:|<!--\$[?!]-->/.test(html)) fail("unresolved boundary");
  return html;
}

export interface LiteOptions {
  /** The script to add (its URL, with a version). */
  scriptSrc: string;
  /** Extra attributes for the script tag, e.g. `data-secure="1"`. */
  scriptAttrs?: string;
}

const KEEP_SCRIPT_TYPE = /\btype="application\/(ld\+)?json"/;

/** The full page's HTML → the script-light page's HTML, with `NONCE_PLACEHOLDER` where the nonce goes. */
export function toLiteHtml(full: string, opts: LiteOptions): string {
  if (!/^<!DOCTYPE html>/i.test(full) || !full.includes("</html>")) fail("not a whole page");
  if (full.includes("data-dgst") || full.includes("__next_error__")) fail("error page");
  let html = resolveBoundaries(full);
  // Scripts: only data (JSON-LD, the hero's JSON) and the tiny early install catcher stay.
  html = html.replace(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi, (tag, attrs: string, body: string) => {
    if (KEEP_SCRIPT_TYPE.test(attrs) && !/\bsrc=/.test(attrs)) return tag;
    if (!/\bsrc=/.test(attrs) && body.includes("__gojoInstall") && body.length < 300) return tag;
    return "";
  });
  // Script preloads go too; stylesheets, fonts and the hero picture's preload stay.
  html = html.replace(/<link\b[^>]*>/gi, (tag) => (/\brel="(modulepreload|expect)"/.test(tag) || (/\brel="preload"/.test(tag) && /\bas="script"/.test(tag)) ? "" : tag));
  html = html.replace(/\bnonce="[^"]*"/g, `nonce="${NONCE_PLACEHOLDER}"`);
  if (/\/_next\/static\/[^"'\s>]*\.js/.test(html)) fail("a Next script is left");
  if (/self\.__next_f|\$RC\(|TURBOPACK/.test(html)) fail("React's inline runtime is left");
  const head = html.indexOf("</head>");
  if (head < 0 || html.indexOf("<title>") < 0 || html.indexOf("<title>") > head) fail("title not in <head>");
  const attrs = opts.scriptAttrs ? ` ${opts.scriptAttrs}` : "";
  const script = `<script src="${opts.scriptSrc}" defer nonce="${NONCE_PLACEHOLDER}"${attrs}></script>`;
  // First paint waits until the whole page is parsed (Chrome; others ignore it): one layout of the
  // page instead of one per chunk the parser hands over, so the work is done before anything shows
  // and nothing blocks a visitor's first tap afterwards. The page is ~30 KB compressed.
  const expect = `<link rel="expect" href="#${END_MARK}" blocking="render">`;
  html = html.slice(0, head) + script + expect + html.slice(head);
  const body = html.lastIndexOf("</body>");
  if (body < 0) fail("no </body>");
  html = html.slice(0, body) + `<span id="${END_MARK}" hidden></span>` + html.slice(body);
  // Marks the page (tests and support can tell which one a visitor got).
  return html.replace(/<html\b/, '<html data-lite=""');
}

/** The nonce the full page was rendered with (to swap it in a page served as it is). */
export const pageNonce = (html: string) => /\bnonce="([^"]+)"/.exec(html)?.[1] ?? null;

/** A `Link` header's preloads without scripts: fonts, styles and pictures stay (the page runs no React). */
export function linkWithoutScripts(link: string): string {
  return link
    .split(/,\s*(?=<)/)
    .filter((entry) => !/\brel="?modulepreload|\bas="?script/i.test(entry) && !/^<[^>]*\.m?js(\?[^>]*)?>/.test(entry))
    .join(", ");
}
