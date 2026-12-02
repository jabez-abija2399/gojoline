// @vitest-environment jsdom
import { act } from "preact/test-utils";
import { createElement, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
// Hydrates as published sites do (Preact), and logs any difference from the prerendered markup.
import { hydrateRoot } from "@/templates/site/src/lib/hydration-check";

/*
 * React refused `javascript:` URLs when it drew a page; Preact doesn't, so the site template's JSX
 * runtime (templates/site/src/lib/preact-jsx.ts) does it the same way (React's own pattern), on the
 * server, while hydrating and in the browser. It matters most in the builder's live preview (the
 * dev server: no schema check, no CSP), where AI-written code runs as it is.
 */

const BAD = ["javascript:alert(1)", "JaVaScRiPt:alert(1)", "java\tscript:alert(1)", "java\nscr\ript:alert(1)", "\u0001 javascript:alert(1)", "  javascript:alert(1)"];

// JSX, as the template is written: it goes through the template's JSX runtime. (Preact writes an
// SVG link as `href` in the browser and as React's `xlink:href` on the server: the hydration case
// leaves it out.)
function links(url: string, svg = true): ReactNode {
  return (
    <div>
      <a href={url}>a</a>
      {createElement("img", { src: url, alt: "" })}
      <form action={url}>
        <button formAction={url}>b</button>
      </form>
      <video poster={url} />
      {svg && (
        <svg>
          <a {...({ xlinkHref: url } as object)}>
            <circle r={1} />
          </a>
        </svg>
      )}
    </div>
  );
}

const urls = (root: Element) =>
  [...root.querySelectorAll("a, img, form, button, video")].flatMap((el) => ["href", "src", "action", "formaction", "poster", "xlink:href"].map((a) => el.getAttribute(a)).filter((v): v is string => v !== null));

afterEach(() => {
  document.body.innerHTML = "";
  vi.restoreAllMocks();
});

describe("script URLs in the site template", () => {
  it.each(BAD)("are refused on the server: %j", (url) => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const html = renderToString(links(url));
    expect(html).not.toMatch(/script\s*:/i);
    expect(html.match(/="#"/g)).toHaveLength(6);
  });

  it.each(BAD)("are refused when the browser draws the page: %j", async (url) => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const root = document.createElement("div");
    document.body.append(root);
    await act(async () => createRoot(root).render(links(url)));
    expect(urls(root)).toEqual(["#", "#", "#", "#", "#", "#"]);
  });

  it.each(BAD)("hydrate to the same refused URLs, with no difference: %j", async (url) => {
    const errors: string[] = [];
    vi.spyOn(console, "error").mockImplementation((...a: unknown[]) => void errors.push(a.join(" ")));
    const root = document.createElement("div");
    root.innerHTML = renderToString(links(url, false));
    document.body.append(root);
    await act(async () => void hydrateRoot(root, links(url, false)));
    expect(errors.filter((e) => /Hydration mismatch|Expected a DOM node/.test(e))).toEqual([]);
    expect(urls(root)).toEqual(["#", "#", "#", "#", "#"]);
  });

  it("leaves ordinary URLs alone", () => {
    const html = renderToString(createElement("a", { href: "/javascript-tips" }, createElement("img", { src: "https://example.com/?javascript:", alt: "" })));
    expect(html).toContain('href="/javascript-tips"');
    expect(html).toContain('src="https://example.com/?javascript:"');
  });
});
