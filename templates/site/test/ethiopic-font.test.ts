import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import fontverter from "fontverter";
import { Blob, Face } from "harfbuzzjs";
import { describe, expect, it } from "vitest";
import { ALWAYS, CORE_FILE, ethiopicChars, fontFaceCss, subsetEthiopic, subsetName } from "../scripts/ethiopic-font.mjs";
import { withoutEthiopicFaces } from "../scripts/only-used-styles";

const core = new URL("../public/fonts/noto-sans-ethiopic-core.woff2", import.meta.url).pathname;
const prerender = new URL("../scripts/prerender.mjs", import.meta.url).pathname;

/** The characters a woff2 font can draw. */
async function covered(woff2: Buffer): Promise<Set<number>> {
  const sfnt = await fontverter.convert(woff2, "sfnt");
  return new Set(new Face(new Blob(sfnt), 0).collectUnicodes());
}

describe("the characters a site's Ge'ez font keeps", () => {
  it("are the Ge'ez letters in its pages, scripts and styles, written or escaped, plus punctuation and numerals", () => {
    const chars = ethiopicChars(['<h1>ቡና</h1> "Coffee"', 'const w={am:"\\u1230\\u120b\\u121d"}', "content: \"ሀ\""]);
    for (const c of "ቡናሰላምሀ") expect(chars).toContain(c);
    for (const c of ALWAYS) expect(chars).toContain(c);
    expect(chars).not.toMatch(/[A-Za-z"<>{}]/);
    expect(ethiopicChars(["ቡና ቡና"]).length).toBe(ALWAYS.length + 2);
  });

  it("names a subset by its bytes, so a changed font is never served from a cache", () => {
    const a = subsetName(Buffer.from("one"));
    expect(a).toMatch(/^noto-sans-ethiopic-[0-9a-f]{8}\.woff2$/);
    expect(subsetName(Buffer.from("one"))).toBe(a);
    expect(subsetName(Buffer.from("two"))).not.toBe(a);
    expect(subsetName(Buffer.from("one"), true)).toMatch(/^noto-sans-ethiopic-narrow-[0-9a-f]{8}\.woff2$/);
  });
});

describe("making the subset", () => {
  it("keeps exactly the site's Ge'ez letters from the bundled cut, far smaller", async () => {
    const dist = mkdtempSync(join(tmpdir(), "geez-"));
    mkdirSync(join(dist, "fonts"));
    copyFileSync(core, join(dist, "fonts", CORE_FILE));
    const font = await subsetEthiopic(dist, ["<p>ሰላም ቡና</p>", 'x="\\u1200"']);
    expect(font.core.subset).toBe(true);
    expect(font.core.file).toMatch(/^noto-sans-ethiopic-[0-9a-f]{8}\.woff2$/);
    const bytes = readFileSync(join(dist, "fonts", font.core.file));
    expect(bytes.length).toBe(font.core.bytes);
    expect(bytes.length).toBeLessThan(readFileSync(core).length / 4);
    const keeps = await covered(bytes);
    for (const c of `ሰላምቡናሀ${ALWAYS}`) expect(keeps.has(c.codePointAt(0)!), c).toBe(true);
    expect(keeps.has("ዘ".codePointAt(0)!)).toBe(false);
    expect([...keeps].every((u) => u >= 0x1200 && u <= 0x137f)).toBe(true);
    expect(font.narrow).toBeUndefined();
  }, 30_000);

  it("falls back to the whole cut when the bundled file isn't there", async () => {
    const dist = mkdtempSync(join(tmpdir(), "geez-"));
    const font = await subsetEthiopic(dist, ["ሰላም"]);
    expect(font.core).toEqual({ file: CORE_FILE, bytes: 0, subset: false });
  });
});

describe("the font rules in each page", () => {
  it("name the subset under the site's base; the regular font never swaps late (no layout shift)", () => {
    const css = fontFaceCss("/demo/cafe/", { core: "noto-sans-ethiopic-1234abcd.woff2" });
    expect(css).toMatch(/^<style>@font-face\{font-family:"Noto Sans Ethiopic";src:url\(\/demo\/cafe\/fonts\/noto-sans-ethiopic-1234abcd\.woff2\) format\("woff2"\);[^}]*font-display:optional;unicode-range:U\+1200-137F\}<\/style>$/);
    expect(css).not.toContain("Narrow");
  });

  it("add the narrow heading cut (swap: its stand-in is width-matched) and its stand-in for condensed sites", () => {
    const css = fontFaceCss("/", { core: "c.woff2", narrow: "n.woff2" });
    expect(css).toContain('font-family:"Noto Sans Ethiopic Narrow";src:url(/fonts/n.woff2)');
    expect(css).toMatch(/"Noto Sans Ethiopic Narrow";[^}]*font-display:swap/);
    expect(css).toMatch(/"Noto Sans Ethiopic Narrow Fallback";src:url\(\/fonts\/c\.woff2\)[^}]*size-adjust:80%;font-display:optional/);
  });

  it("replace the CSS's own Ge'ez rules, which a build leaves out (other fonts stay)", () => {
    const css = `@font-face {\n  font-family: "Fraunces";\n  src: url("/fonts/fraunces-latin.woff2") format("woff2");\n}\n@font-face {\n  font-family: "Noto Sans Ethiopic";\n  src: url("/fonts/noto-sans-ethiopic-core.woff2") format("woff2");\n  unicode-range: U+1200-137F;\n}\n@font-face { font-family: "Noto Sans Ethiopic Narrow"; src: url("/fonts/noto-sans-ethiopic-narrow.woff2"); }\n.x { color: red; }`;
    const out = withoutEthiopicFaces(css);
    expect(out).toContain("Fraunces");
    expect(out).toContain(".x { color: red; }");
    expect(out).not.toContain("noto-sans-ethiopic");
    for (const file of ["styles.css", "design.css"]) {
      const real = readFileSync(new URL(`../src/${file}`, import.meta.url), "utf8");
      expect(real).toContain("noto-sans-ethiopic-");
      expect(withoutEthiopicFaces(real)).not.toContain("noto-sans-ethiopic-");
    }
  });
});

describe("prerendering with the site's subset", () => {
  it("writes the subset, puts its rules in every page, preloads it on Amharic pages and drops the whole cut", () => {
    const dir = mkdtempSync(join(tmpdir(), "prerender-geez-"));
    for (const d of ["dist/fonts", "dist/assets", "dist-ssr"]) mkdirSync(join(dir, d), { recursive: true });
    copyFileSync(core, join(dir, "dist", "fonts", CORE_FILE));
    writeFileSync(join(dir, "dist", "index.html"), '<html lang="<!--app-lang-->"><head><!--app-head--></head><body><!--app-html--></body></html>');
    // A word only the page script shows (a status after a tap) is kept too.
    writeFileSync(join(dir, "dist", "assets", "index-abc.js"), 'const w="\\u1270\\u120d\\u12ae\\u120d";');
    writeFileSync(
      join(dir, "dist-ssr", "entry-server.js"),
      `export async function prepare() {}
export function routes() { return ["/", "/am"]; }
export function siteUrl() { return undefined; }
export function render(url) {
  const am = url === "/am";
  const head = am ? '<link rel="preload" href="/fonts/${CORE_FILE}" as="font" type="font/woff2" crossorigin>' : '<link rel="preload" href="/fonts/fraunces-latin.woff2" as="font" type="font/woff2" crossorigin>';
  return { url, lang: am ? "am" : "en", html: am ? "<h1>ሰላም</h1>" : "<h1>Hello</h1><a>አማርኛ</a>", head, htmlAttrs: { lang: am ? "am" : "en", style: "" } };
}`,
    );
    const r = spawnSync("node", [prerender], { cwd: dir, encoding: "utf8", timeout: 60_000 });
    expect(r.status, r.stderr).toBe(0);
    const fonts = readdirSync(join(dir, "dist", "fonts"));
    const subset = fonts.find((f) => /^noto-sans-ethiopic-[0-9a-f]{8}\.woff2$/.test(f))!;
    expect(subset).toBeTruthy();
    expect(existsSync(join(dir, "dist", "fonts", CORE_FILE))).toBe(false);
    const am = readFileSync(join(dir, "dist", "am", "index.html"), "utf8");
    const en = readFileSync(join(dir, "dist", "index.html"), "utf8");
    expect(am).toContain(`<link rel="preload" href="/fonts/${subset}" as="font"`);
    expect(am).not.toContain(CORE_FILE);
    // English pages keep their heading font's preload; the Ge'ez rules load it only if a Ge'ez letter shows.
    expect(en).toContain("fraunces-latin.woff2");
    expect(en).not.toContain(`rel="preload" href="/fonts/${subset}"`);
    for (const html of [am, en]) expect(html).toContain(`src:url(/fonts/${subset}) format("woff2")`);
    expect(r.stdout).toMatch(/Ge'ez font: \d+ characters/);
  }, 60_000);
});
