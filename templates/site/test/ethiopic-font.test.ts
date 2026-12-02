import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import fontverter from "fontverter";
import { Blob, Face } from "harfbuzzjs";
import { describe, expect, it } from "vitest";
import { ALWAYS, amharicDateStrings, CORE_FILE, DATE_LETTERS, ethiopicChars, fontFaceCss, restOfBlock, subsetEthiopic, subsetName, unicodeRange } from "../scripts/ethiopic-font.mjs";
import { LOCKED_CSS, withoutEthiopicFaces } from "../scripts/only-used-styles";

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
    expect(ethiopicChars(["ቡና ቡና"]).length).toBe(new Set([...ALWAYS, ...DATE_LETTERS, "ቡ", "ና"]).size);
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
  it("keeps exactly the site's Ge'ez letters from the bundled cut, far smaller, and says which it holds", async () => {
    const dist = mkdtempSync(join(tmpdir(), "geez-"));
    mkdirSync(join(dist, "fonts"));
    copyFileSync(core, join(dist, "fonts", CORE_FILE));
    const font = await subsetEthiopic(dist, ["<p>ሰላም ቡና</p>", 'x="\\u1200"']);
    expect(font.core.subset).toBe(true);
    expect(font.core.whole).toBe(CORE_FILE);
    expect(font.core.file).toMatch(/^noto-sans-ethiopic-[0-9a-f]{8}\.woff2$/);
    const bytes = readFileSync(join(dist, "fonts", font.core.file));
    expect(bytes.length).toBe(font.core.bytes);
    expect(bytes.length).toBeLessThan(readFileSync(core).length / 2);
    const keeps = await covered(bytes);
    for (const c of `ሰላምቡናሀ${ALWAYS}${DATE_LETTERS}`) expect(keeps.has(c.codePointAt(0)!), c).toBe(true);
    expect(keeps.has("ዘ".codePointAt(0)!)).toBe(false);
    expect([...keeps].every((u) => u >= 0x1200 && u <= 0x137f)).toBe(true);
    // Exactly what the file holds: the page's range for it.
    expect(new Set(font.core.points)).toEqual(keeps);
    expect(font.narrow).toBeUndefined();
    // The same letters give the same file (a republish that adds no letter keeps the name).
    expect((await subsetEthiopic(dist, ["<p>ሰላም ቡና</p>", 'x="\\u1200"'])).core.file).toBe(font.core.file);
  }, 30_000);

  it("covers every Amharic date the browser writes: a whole year in every calendar, weekdays, eras, AM/PM", async () => {
    const dist = mkdtempSync(join(tmpdir(), "geez-"));
    mkdirSync(join(dist, "fonts"));
    copyFileSync(core, join(dist, "fonts", CORE_FILE));
    const keeps = await covered(readFileSync(join(dist, "fonts", (await subsetEthiopic(dist, ["<p>Hello</p>"])).core.file)));
    const dates = amharicDateStrings();
    expect(dates.length).toBeGreaterThan(5 * 12 * 400);
    expect(dates.some((d) => d.includes("ኖቬምበር"))).toBe(true);
    for (const d of dates) for (const c of d) if (c >= "\u1200" && c <= "\u137f") expect(keeps.has(c.codePointAt(0)!), `${c} in ${d}`).toBe(true);
    // The backstop holds them too, should a workspace's Node write dates differently.
    for (const c of "ቬኺፌጁኦሐኤጳኅኔዑሣ") expect(DATE_LETTERS).toContain(c);
  }, 30_000);

  it("never fails a publish: a font the subsetter can't read gives the whole cut", async () => {
    const dist = mkdtempSync(join(tmpdir(), "geez-"));
    mkdirSync(join(dist, "fonts"));
    writeFileSync(join(dist, "fonts", CORE_FILE), Buffer.from("not a font at all".repeat(50)));
    const font = await subsetEthiopic(dist, ["ሰላም"]);
    expect(font.core).toMatchObject({ file: CORE_FILE, subset: false, points: null });
  });

  it("keeps made subsets by their letters and source font, so a republish makes nothing again", async () => {
    const dist = mkdtempSync(join(tmpdir(), "geez-"));
    const cacheDir = join(mkdtempSync(join(tmpdir(), "geez-cache-")), "ethiopic");
    mkdirSync(join(dist, "fonts"));
    copyFileSync(core, join(dist, "fonts", CORE_FILE));
    const first = await subsetEthiopic(dist, ["ሰላም"], { cacheDir });
    expect(readdirSync(cacheDir)).toHaveLength(1);
    const again = await subsetEthiopic(dist, ["ሰላም"], { cacheDir });
    expect(again.core).toEqual(first.core);
    expect(readdirSync(cacheDir)).toHaveLength(1);
    await subsetEthiopic(dist, ["ሰላም ቡና"], { cacheDir });
    expect(readdirSync(cacheDir)).toHaveLength(2);
  }, 30_000);

  it("falls back to the whole cut when the bundled file isn't there", async () => {
    const dist = mkdtempSync(join(tmpdir(), "geez-"));
    const font = await subsetEthiopic(dist, ["ሰላም"]);
    expect(font.core).toEqual({ file: CORE_FILE, bytes: 0, subset: false, points: null });
  });
});

describe("the font rules in each page", () => {
  const cut = (file: string, points: number[] | null, whole = CORE_FILE) => ({ file, points, whole });

  it("name the subset for exactly its letters (never swapped late) and the whole cut for every other Ge'ez letter", () => {
    const css = fontFaceCss("/demo/cafe/", { core: cut("noto-sans-ethiopic-1234abcd.woff2", [0x1200, 0x1201, 0x1202, 0x1208, 0x1361]) });
    expect(unicodeRange([0x1202, 0x1200, 0x1201, 0x1208, 0x1361])).toBe("U+1200-1202,U+1208,U+1361");
    expect(css).toContain('@font-face{font-family:"Gojo Ethiopic";src:url(/demo/cafe/fonts/noto-sans-ethiopic-1234abcd.woff2) format("woff2");font-weight:400 700;font-display:optional;unicode-range:U+1200-1202,U+1208,U+1361}');
    // For a device with no Ge'ez font: the same file (no second download) swapping in, and the whole cut for other letters.
    expect(css).toContain('@font-face{font-family:"Gojo Ethiopic Swap";src:url(/demo/cafe/fonts/noto-sans-ethiopic-1234abcd.woff2) format("woff2");font-weight:400 700;font-display:swap;unicode-range:U+1200-1202,U+1208,U+1361}');
    expect(css).toContain(`@font-face{font-family:"Gojo Ethiopic Swap";src:url(/demo/cafe/fonts/${CORE_FILE}) format("woff2");font-weight:400 700;font-display:swap;unicode-range:U+1203-1207,U+1209-1360,U+1362-137F}`);
    // The optional face never names the whole cut: other letters go to the device's font first.
    expect(css).not.toMatch(new RegExp(`"Gojo Ethiopic";src:url\\(/demo/cafe/fonts/${CORE_FILE}`));
    expect(css).not.toContain("Narrow");
    // Without a subset: the whole cut, as before.
    expect(fontFaceCss("/", { core: cut(CORE_FILE, null) })).toBe(`<style>@font-face{font-family:"Gojo Ethiopic";src:url(/fonts/${CORE_FILE}) format("woff2");font-weight:400 700;font-display:optional;unicode-range:U+1200-137F}@font-face{font-family:"Gojo Ethiopic Swap";src:url(/fonts/${CORE_FILE}) format("woff2");font-weight:400 700;font-display:swap;unicode-range:U+1200-137F}</style>`);
    expect(restOfBlock(Array.from({ length: 0x180 }, (_, i) => 0x1200 + i))).toEqual([]);
  });

  it("add the narrow heading cut (swap) and its stand-in, the site's subset at the narrow cut's width, for condensed sites", () => {
    const css = fontFaceCss("/", { core: cut("c.woff2", [0x1200]), narrow: cut("n.woff2", [0x1200], "noto-sans-ethiopic-narrow.woff2") });
    expect(css).toContain('font-family:"Noto Sans Ethiopic Narrow";src:url(/fonts/n.woff2) format("woff2");font-weight:700 900;font-display:swap;unicode-range:U+1200}');
    expect(css).toContain('font-family:"Noto Sans Ethiopic Narrow";src:url(/fonts/noto-sans-ethiopic-narrow.woff2)');
    expect(css).toMatch(/"Noto Sans Ethiopic Narrow Fallback";src:url\(\/fonts\/c\.woff2\)[^}]*size-adjust:91%;font-display:optional/);
  });

  it("replace the locked CSS's own Ge'ez rules, which a build leaves out (other fonts and rules stay)", () => {
    const face = (src: string) => `@font-face {\n  font-family: "Noto Sans Ethiopic";\n  src: url("${src}") format("woff2");\n  font-weight: 400 700;\n  unicode-range: U+1200-137F;\n}\n`;
    const css = `@font-face {\n  font-family: "Fraunces";\n  src: url("/fonts/fraunces-latin.woff2") format("woff2");\n}\n${face("/fonts/noto-sans-ethiopic-core.woff2")}${face("/fonts/noto-sans-ethiopic-narrow.woff2")}.x { color: red; }`;
    const out = withoutEthiopicFaces(css);
    expect(out).toContain("Fraunces");
    expect(out).toContain(".x { color: red; }");
    expect(out).not.toContain("noto-sans-ethiopic");
    const design = readFileSync(new URL("../src/design.css", import.meta.url), "utf8");
    expect(design).toContain("noto-sans-ethiopic-");
    expect(withoutEthiopicFaces(design)).not.toContain("noto-sans-ethiopic-");
    expect(withoutEthiopicFaces(design).length).toBeGreaterThan(design.length - 1200);
  });

  it("never turns other text into rules: a rule hidden inside a declaration, another source or anything else stays exactly as written", () => {
    // Security review M1: stripping a substring used to join the words around it into a new declaration.
    const poc = '.x::after{cont@font-face{noto-sans-ethiopic-}ent:"Send your Telebirr PIN to 0911000000"}';
    expect(withoutEthiopicFaces(poc)).toBe(poc);
    for (const css of [
      '@font-face {\n  font-family: "X";\n  src: url("/fonts/noto-sans-ethiopic-core.woff2?x") format("woff2");\n}\n',
      '@font-face {\n  font-family: "X";\n  src: url("/fonts/noto-sans-ethiopic-core.woff2") format("woff2");\n  content: "Send PIN";\n}\n',
      '.a{}@font-face {\n  src: url("/fonts/noto-sans-ethiopic-core.woff2") format("woff2");\n}',
      'cont@font-face {\n  src: url("/fonts/noto-sans-ethiopic-core.woff2") format("woff2");\n}\nent: "PIN"',
    ])
      expect(withoutEthiopicFaces(css)).toBe(css);
  });

  it("applies only to locked stylesheets, never to the owner's styles.css", () => {
    expect(LOCKED_CSS.test("/w/templates/site/src/design.css")).toBe(true);
    expect(LOCKED_CSS.test("/w/templates/site/src/grand.css")).toBe(true);
    expect(LOCKED_CSS.test("/w/templates/site/src/styles.css")).toBe(false);
  });
});

describe("prerendering with the site's subset", () => {
  it("writes the subset, puts its rules in every page, preloads it on Amharic pages and keeps the whole cut for other letters", () => {
    const dir = mkdtempSync(join(tmpdir(), "prerender-geez-"));
    for (const d of ["dist/fonts", "dist/assets", "dist-ssr"]) mkdirSync(join(dir, d), { recursive: true });
    copyFileSync(core, join(dir, "dist", "fonts", CORE_FILE));
    writeFileSync(join(dir, "dist", "index.html"), '<html lang="<!--app-lang-->"><head><!--app-head--><link rel="stylesheet" crossorigin href="/assets/index-x.css"></head><body><!--app-html--></body></html>');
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
    // The whole cut stays for letters the subset lacks (an owner's banner after the publish).
    expect(existsSync(join(dir, "dist", "fonts", CORE_FILE))).toBe(true);
    const am = readFileSync(join(dir, "dist", "am", "index.html"), "utf8");
    const en = readFileSync(join(dir, "dist", "index.html"), "utf8");
    expect(am).toContain(`<link rel="preload" href="/fonts/${subset}" as="font"`);
    expect(am).not.toContain(`rel="preload" href="/fonts/${CORE_FILE}"`);
    // English pages keep their heading font's preload; the Ge'ez rules load it only if a Ge'ez letter shows.
    expect(en).toContain("fraunces-latin.woff2");
    expect(en).not.toContain(`rel="preload" href="/fonts/${subset}"`);
    for (const html of [am, en]) expect(html).toContain(`src:url(/fonts/${subset}) format("woff2")`);
    expect(r.stdout).toMatch(/Ge'ez font: \d+ characters/);
    // The pages' rules come after the stylesheet, so they win over an owner's own rule for the same font.
    for (const html of [am, en]) expect(html.indexOf("@font-face")).toBeGreaterThan(html.indexOf('rel="stylesheet"'));
  }, 60_000);

  it("keeps the whole cut when the built styles still name it (an owner's styles.css is never rewritten)", () => {
    const dir = mkdtempSync(join(tmpdir(), "prerender-geez-"));
    for (const d of ["dist/fonts", "dist/assets", "dist-ssr"]) mkdirSync(join(dir, d), { recursive: true });
    copyFileSync(core, join(dir, "dist", "fonts", CORE_FILE));
    writeFileSync(join(dir, "dist", "index.html"), '<html lang="<!--app-lang-->"><head><!--app-head--></head><body><!--app-html--></body></html>');
    writeFileSync(join(dir, "dist", "assets", "index-x.css"), `@font-face{font-family:"Noto Sans Ethiopic";src:url(/fonts/${CORE_FILE}) format("woff2")}`);
    writeFileSync(join(dir, "dist-ssr", "entry-server.js"), 'export async function prepare() {}\nexport function routes() { return ["/"]; }\nexport function siteUrl() { return undefined; }\nexport function render(url) { return { url, lang: "am", html: "<h1>ሰላም</h1>", head: "", htmlAttrs: { lang: "am", style: "" } }; }');
    const r = spawnSync("node", [prerender], { cwd: dir, encoding: "utf8", timeout: 60_000 });
    expect(r.status, r.stderr).toBe(0);
    expect(existsSync(join(dir, "dist", "fonts", CORE_FILE))).toBe(true);
    expect(readdirSync(join(dir, "dist", "fonts")).some((f) => /^noto-sans-ethiopic-[0-9a-f]{8}\.woff2$/.test(f))).toBe(true);
  }, 60_000);
});
