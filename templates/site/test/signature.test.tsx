import { readFileSync } from "node:fs";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { App } from "../src/App";
import { siteSchema } from "../src/lib/schema";
import type { Site, Theme } from "../src/lib/types";

const cafe = () => JSON.parse(readFileSync(new URL("../presets/cafe.json", import.meta.url), "utf8")) as Site;
const css = readFileSync(new URL("../src/signature.css", import.meta.url), "utf8");
const html = (site: Site, page = 0) => renderToString(<App site={site} page={site.pages[page]!} lang="en" />);

/** The styles whose first section takes the band (the band's own selector lists them). */
const BANDED = ["warm", "editorial", "bold", "clean", "bento", "organic", "cinematic", "brutal", "kinetic"];

describe("a site's signature detail", () => {
  it("is one of the known bands, or none", () => {
    const site = cafe();
    const check = (signature: unknown) => siteSchema.safeParse({ ...site, theme: { ...site.theme, signature } }).success;
    expect(check("tibeb")).toBe(true);
    expect(check("mesob")).toBe(true);
    expect(check(undefined)).toBe(true);
    expect(check("confetti")).toBe(false);
  });

  it("marks the home page only, and only when set", () => {
    const site = cafe();
    expect(html(site)).not.toContain("data-signature");
    site.theme.signature = "tibeb";
    expect(site.pages[0]!.path).toBe("/");
    expect(html(site)).toContain('data-signature="tibeb"');
    const inner = site.pages.findIndex((p) => p.path !== "/");
    expect(inner).toBeGreaterThan(0);
    expect(html(site, inner)).not.toContain("data-signature");
  });

  it("is drawn only in the styles that take it: never over another style's own band or frame", () => {
    const styles = [...css.matchAll(/\[data-style="([a-z]+)"\]/g)].map((m) => m[1]);
    expect(new Set(styles)).toEqual(new Set(BANDED));
    const all: NonNullable<Theme["style"]>[] = ["warm", "editorial", "bold", "clean", "luxe", "swiss", "bento", "organic", "cinematic", "brutal", "calm", "kinetic", "grand", "avant", "precise", "monochrome", "drafting", "noir", "folio", "estate", "voyage", "museum"];
    // luxe and swiss draw their own band there, grand its photo frame; the rest keep fixed colours or no decoration.
    for (const own of ["luxe", "swiss", "grand", "calm", "monochrome", "drafting", "precise", "museum", "noir", "avant", "folio", "estate", "voyage"]) {
      expect(all).toContain(own);
      expect(styles).not.toContain(own);
    }
    // On the section's lower edge, so padding never leaves it against the content.
    expect(css).toMatch(/section:first-child::after \{[^}]*position: absolute;[^}]*bottom: 0;/);
    for (const s of ["tibeb", "mesob"]) expect(css).toContain(`[data-signature="${s}"] {`);
  });
});
