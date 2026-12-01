import { describe, expect, it } from "vitest";
import { LiteHtmlError, NONCE_PLACEHOLDER, endOfDiv, linkWithoutScripts, pageNonce, resolveBoundaries, toLiteHtml } from "./strip";

const N = 'nonce="abc123=="';
/** A page shaped like Next 16's streamed output: two Suspense boundaries, React's inline runtime, chunks. */
function page(extra = "") {
  return [
    "<!DOCTYPE html><html lang=\"en\"><head><meta charSet=\"utf-8\"/>",
    `<link rel="stylesheet" href="/_next/static/chunks/a.css" ${N} data-precedence="next"/>`,
    `<link rel="preload" as="script" fetchPriority="low" ${N} href="/_next/static/chunks/x.js"/>`,
    `<script src="/_next/static/chunks/x.js" async="" ${N}></script>`,
    "<title>Gojoline</title>",
    `<script ${N}>addEventListener("beforeinstallprompt",function(e){e.preventDefault();window.__gojoInstall=e});</script>`,
    "</head><body><main><h1>Hi</h1>",
    "<!--$?--><template id=\"B:0\"></template><!--/$-->",
    "<!--$?--><template id=\"B:1\"></template><!--/$-->",
    "</main>",
    `<script ${N}>requestAnimationFrame(function(){$RT=performance.now()});</script>`,
    '<div hidden id="S:0"><section id="one"><div><div>Inner</div></div><script type="application/ld+json">{"a":"<div>"}</script></section></div>',
    `<script ${N}>$RB=[];$RC=function(a,b){};$RC("B:0","S:0")</script>`,
    '<div hidden id="S:1"><footer>Foot</footer></div>',
    `<script ${N}>$RC("B:1","S:1")</script>`,
    `<script ${N}>(self.__next_f=self.__next_f||[]).push([0])</script>`,
    extra,
    "</body></html>",
  ].join("");
}

describe("script-light home page HTML", () => {
  it("finds the end of a div, skipping script text", () => {
    const html = '<div a><div></div><script>"</div>"</script></div>tail';
    expect(html.slice(endOfDiv(html, 0))).toBe("tail");
  });

  it("puts streamed boundaries in place", () => {
    const out = resolveBoundaries(page());
    expect(out).toContain('<main><h1>Hi</h1><!--$--><section id="one"><div><div>Inner</div></div>');
    expect(out).toContain("<!--$--><footer>Foot</footer><!--/$--></main>");
    expect(out).not.toMatch(/<template id="B:|hidden id="S:/);
  });

  it("fills a placeholder from a segment React streamed in a hidden <svg> (SVG content, e.g. a QR code)", () => {
    const html = [
      '<html><body><svg viewBox="0 0 2 2"><template id="P:5"></template></svg>',
      '<svg aria-hidden="true" style="display:none" id="S:5"><path d="M0 0h1v1H0z"></path><svg><path d="M1 1h1"></path></svg></svg>',
      `<script ${N}>$RS("S:5","P:5")</script></body></html>`,
    ].join("");
    const out = resolveBoundaries(html);
    expect(out).toContain('<svg viewBox="0 0 2 2"><path d="M0 0h1v1H0z"></path><svg><path d="M1 1h1"></path></svg></svg>');
    expect(out).not.toContain('id="S:5"');
  });

  it("keeps markup, styles, data and the install catcher; drops React and Next scripts", () => {
    const out = toLiteHtml(page(), { scriptSrc: "/landing/home.js?v=1" });
    expect(out).toContain('<link rel="stylesheet" href="/_next/static/chunks/a.css"');
    expect(out).toContain('type="application/ld+json"');
    expect(out).toContain("__gojoInstall");
    expect(out).not.toMatch(/_next\/static\/chunks\/[^"]*\.js|__next_f|\$RC|\$RT/);
    expect(out).toContain(`<script src="/landing/home.js?v=1" defer nonce="${NONCE_PLACEHOLDER}"></script>`);
    expect(out).toContain('<link rel="expect" href="#lite-end" blocking="render">');
    expect(out).toMatch(/<span id="lite-end" hidden><\/span><\/body>/);
    expect(out).not.toContain("abc123");
    expect(out.startsWith('<!DOCTYPE html><html data-lite="" lang="en">')).toBe(true);
  });

  it("refuses what it can't make safe (the caller then serves the React page)", () => {
    expect(() => toLiteHtml(page().replace("$RC(\"B:1\"", "$RX(\"B:1\""), { scriptSrc: "/s.js" })).toThrow(LiteHtmlError);
    expect(() => toLiteHtml(page().replace('<div hidden id="S:1">', '<div hidden id="S:9">'), { scriptSrc: "/s.js" })).toThrow(LiteHtmlError);
    expect(() => toLiteHtml(page('<script type="module" src="/_next/static/chunks/y.js"></script>'.replace("<script", "<link").replace("></script>", ">")), { scriptSrc: "/s.js" })).toThrow(LiteHtmlError);
    expect(() => toLiteHtml("<html></html>", { scriptSrc: "/s.js" })).toThrow(LiteHtmlError);
  });

  it("keeps fonts and styles from the Link header, never scripts", () => {
    const link = [
      '</f.woff2>; rel=preload; as="font"; crossorigin=""; type="font/woff2"',
      '</_next/static/chunks/a.js>; rel=preload; as="script"; nonce="x"',
      '</_next/static/chunks/b.js>; rel=modulepreload',
      '</s.css>; rel=preload; as="style"',
    ].join(", ");
    expect(linkWithoutScripts(link)).toBe('</f.woff2>; rel=preload; as="font"; crossorigin=""; type="font/woff2", </s.css>; rel=preload; as="style"');
  });

  it("reads the page's nonce", () => {
    expect(pageNonce(page())).toBe("abc123==");
  });
});
