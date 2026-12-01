/**
 * The builder's live preview only (main.tsx loads this in the dev server, never in a published
 * build): words still to be filled, "[your most common question]", get a dashed underline and a
 * tint so they don't pass for finished text. Uses the CSS Custom Highlight API, so the page's DOM
 * (React's) is never touched; browsers without it simply show the words plain.
 */
const NAME = "gojo-placeholder";
const PLACEHOLDER = /\[[^\]\n]{2,40}\]/g;

/** Start and end of each [placeholder] in a text (the same shape the publish check refuses). */
export function placeholderRanges(text: string): [number, number][] {
  return [...text.matchAll(PLACEHOLDER)].map((m) => [m.index, m.index + m[0].length]);
}

type HighlightApi = { highlights: Map<string, unknown> };

export function markPlaceholders(root: HTMLElement = document.body): () => void {
  const api = (globalThis as { CSS?: Partial<HighlightApi> }).CSS;
  const Highlight = (globalThis as { Highlight?: new (...ranges: Range[]) => unknown }).Highlight;
  if (!api?.highlights || !Highlight) return () => {};
  const style = document.createElement("style");
  style.textContent = `::highlight(${NAME}){background-color:color-mix(in srgb,var(--site-highlight,var(--site-primary)) 22%,transparent);text-decoration:underline dashed currentColor 1px;text-underline-offset:3px}`;
  document.head.append(style);
  let frame = 0;
  const scan = () => {
    frame = 0;
    const ranges: Range[] = [];
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      for (const [start, end] of placeholderRanges(node.nodeValue ?? "")) {
        const r = document.createRange();
        r.setStart(node, start);
        r.setEnd(node, end);
        ranges.push(r);
      }
    }
    api.highlights!.set(NAME, new Highlight(...ranges));
  };
  const observer = new MutationObserver(() => {
    if (!frame) frame = requestAnimationFrame(scan);
  });
  observer.observe(root, { subtree: true, childList: true, characterData: true });
  scan();
  return () => {
    observer.disconnect();
    api.highlights!.delete(NAME);
    style.remove();
  };
}
