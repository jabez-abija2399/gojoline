/**
 * The page an admin's preview frame shows: one rendered special section with the site's CSS.
 * The frame is sandboxed (no scripts); this page's own policy also forbids any network request,
 * so a preview can't load or send anything.
 */
export function previewDocument(sectionHtml: string, css: string, lang: "en" | "am"): string {
  // A "</style>" inside the CSS would end the style element early.
  const safeCss = css.replace(/<\/style/gi, "<\\/style");
  return `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:"><meta name="viewport" content="width=device-width,initial-scale=1"><style>${safeCss}</style></head><body>${sectionHtml}</body></html>`;
}
