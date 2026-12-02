/**
 * A start tag with these attributes, as a regular expression's source, for markup checks that hold
 * whichever renderer drew the page (scripts/renderer.ts): Preact writes `class` last, attribute
 * names in lower case (colspan, inputmode), empty ones bare (`data-early`) and a style with a
 * closing ";"; React keeps the written order and case, writes `=""` and no closing ";".
 * A value of `true` is an empty attribute. Other attributes may sit in between (none whose value holds ">").
 */
export function tag(name: string, attrs: Record<string, string | true>): string {
  const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
  const checks = Object.entries(attrs).map(([k, v]) => {
    const value = v === true ? `(?:="")?(?=[\\s/>])` : k === "style" ? `="${esc(v.replace(/;$/, ""))};?"` : `="${esc(v)}"`;
    // The name in either case (colSpan, colspan).
    const attr = [...k].map((c) => (/[a-z]/i.test(c) ? `[${c.toLowerCase()}${c.toUpperCase()}]` : esc(c))).join("");
    return `(?=[^>]*\\s${attr}${value})`;
  });
  return `<${name}${checks.join("")}[^>]*>`;
}

/** The same as a RegExp (`flags` as for RegExp). */
export const tagRe = (name: string, attrs: Record<string, string | true>, flags = "") => new RegExp(tag(name, attrs), flags);
