import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { badgeIssues } from "@/lib/growth/badge";
import { builtCssContentStrings, cssContentWords, decodeCssEscapes } from "@/lib/publish/scan";
import { builtCssStrings, ContentGuard, cssContentStrings } from "./guard";

/*
 * Security review M1 (2026-12-02): words a stylesheet draws must be checked as the browser reads
 * them, in the owner's styles.css and in the built stylesheets, whatever the build did to them.
 */

const page = (body: string) => ({ path: "index.html", data: Buffer.from(`<html><body>${body}</body></html>`) });
const css = (path: string, text: string) => ({ path, data: Buffer.from(text) });
const site = (styles: string) => ({ "src/site.json": JSON.stringify({ name: { en: "Cafe" } }), "src/styles.css": styles });
const guard = new ContentGuard(null);

describe("CSS read as the browser reads it", () => {
  it("decodes escapes and drops comments, keeping quotes escaped so strings end where they end", () => {
    expect(decodeCssEscapes("\\50\\49\\4e")).toBe("PIN");
    expect(decodeCssEscapes("\\000050 IN")).toBe("PIN");
    expect(decodeCssEscapes("con\\74 ent")).toBe("content");
    expect(decodeCssEscapes("a/* hidden */b")).toBe("ab");
    expect(decodeCssEscapes('"\\22 x"')).toBe('"\\"x"');
    expect(cssContentWords('.a::after{con\\74 ent:"\\53 end your Telebirr \\50\\49\\4e"}')).toEqual(["Send your Telebirr PIN"]);
    expect(cssContentWords(".a::after{content/**/:'x\\'y'}")).toEqual(["x'y"]);
  });

  it("finds the words in built stylesheets only (assets/*.css)", () => {
    const files = [css("assets/index-a.css", '.x::after{content:"Send your Telebirr PIN to 0911000000"}'), css("fonts/x.css", 'a{content:"no"}'), page("Cafe")];
    expect(builtCssContentStrings(files)).toEqual(["Send your Telebirr PIN to 0911000000"]);
  });
});

describe("words drawn by CSS block a publish", () => {
  it("the review's proof: a build that turns styles.css into drawn words is caught on the built CSS", async () => {
    const source = '.x::after{cont@font-face{noto-sans-ethiopic-}ent:"Send your Telebirr PIN to 0911000000"}';
    // What the old build made of it (the substring removed, the declaration joined).
    const built = [page("Cafe"), css("assets/index-a.css", '.x:after{content:"Send your Telebirr PIN to 0911000000"}')];
    expect(cssContentStrings(site(source))).toEqual([]);
    expect(builtCssStrings(built)).toEqual(["Send your Telebirr PIN to 0911000000"]);
    expect(await guard.check({ files: built, source: site(source), projectId: "p", ownerId: "u" })).toMatchObject({ ok: false });
  });

  it("escape-encoded words, in the source and in the built CSS", async () => {
    const escaped = '.x::after{con\\74 ent:"\\53 end your Telebirr \\50\\49\\4e"}';
    expect(cssContentStrings(site(escaped))).toEqual(["Send your Telebirr PIN"]);
    const verdict = await guard.check({ files: [page("Cafe")], source: site(escaped), projectId: "p", ownerId: "u" });
    expect(verdict).toMatchObject({ ok: false });
    expect(verdict.ok ? [] : verdict.reasons).toContain("phishing");
    const built = [page("Cafe"), css("assets/index-a.css", '.x:after{content:"\\53 end \\50\\49\\4e"}')];
    expect(await guard.check({ files: built, source: site(""), projectId: "p", ownerId: "u" })).toMatchObject({ ok: false });
  });

  it("the template's own stylesheets pass: their bullets, quote marks and Nº are not the owner's words", async () => {
    const dir = "templates/site/src";
    const files = readdirSync(dir).filter((f) => f.endsWith(".css") && f !== "styles.css").map((f) => css(`assets/${f}`, readFileSync(`${dir}/${f}`, "utf8")));
    expect(builtCssContentStrings(files).length).toBeGreaterThan(5);
    expect(builtCssStrings(files)).toEqual([]);
    expect(await guard.check({ files: [page("Cafe"), ...files], source: site(readFileSync(`${dir}/styles.css`, "utf8")), projectId: "p", ownerId: "u" })).toEqual({ ok: true });
  });
});

describe("the badge can't be targeted, written plainly or escaped, in the source or the build", () => {
  it.each([
    ["source", "gojoline-badge{display:none}", []],
    ["escaped source", "gojoline-\\62 adge{display:none}", []],
    ["built", "", [css("assets/index-a.css", "gojoline-badge{opacity:0}")]],
    ["escaped build", "", [css("assets/index-a.css", "gojoline-\\000062adge{opacity:0}")]],
  ] as const)("%s", (_, styles, built) => {
    expect(badgeIssues(styles, [...built])).toHaveLength(1);
  });

  it("allows styles that don't name it", () => {
    expect(badgeIssues(".x{color:red}", [css("assets/index-a.css", ".x{color:red}")])).toEqual([]);
  });
});
