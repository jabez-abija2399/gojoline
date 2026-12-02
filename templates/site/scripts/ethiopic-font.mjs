// The Ge'ez font a published site ships: a subset of Noto Sans Ethiopic with only the characters
// the site shows, made at build time (scripts/prerender.mjs) from the bundled core cut.
//
// The built CSS carries no Ge'ez @font-face (scripts/only-used-styles.ts strips it); every page
// gets the rules inline instead (`fontFaceCss`), naming the subset file, whose name holds a hash of
// its bytes (fonts are cached for 30 days). Without `subset-font` (an older workspace image) or
// the core file, the rules name the whole core cut, as before.
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

/** The bundled cuts (public/fonts): core (regular to bold) and the narrow heading cut of condensed sites. */
export const CORE_FILE = "noto-sans-ethiopic-core.woff2";
export const NARROW_FILE = "noto-sans-ethiopic-narrow.woff2";

/**
 * Always kept, whatever the content: Ethiopic punctuation (፡ ። ፣ ፤ ፥ ፦ ፧ ፨), and the Ethiopic
 * numerals 1 to 10 and 20 that the styles' `ethiopic-numeric` counters draw (avant, voyage, chapters).
 */
export const ALWAYS = "፠፡።፣፤፥፦፧፨፩፪፫፬፭፮፯፰፱፲፳";

const GEEZ = /[ሀ-፿]/gu;

/**
 * The Ge'ez characters in some built files (pages, scripts, styles), sorted, plus `ALWAYS`.
 * `\uXXXX` escapes are read too (a minifier may write characters that way in scripts or data).
 */
export function ethiopicChars(texts) {
  const found = new Set(ALWAYS);
  for (const raw of texts) {
    const text = raw.replace(/\\u(12[0-9a-fA-F]{2}|13[0-7][0-9a-fA-F])/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
    for (const m of text.matchAll(GEEZ)) found.add(m[0]);
  }
  return [...found].sort().join("");
}

/** `noto-sans-ethiopic-<8 hex of the bytes' SHA-256>.woff2` (narrow: `noto-sans-ethiopic-narrow-<hash>`). */
export function subsetName(bytes, narrow = false) {
  return `noto-sans-ethiopic-${narrow ? "narrow-" : ""}${createHash("sha256").update(bytes).digest("hex").slice(0, 8)}.woff2`;
}

/** subset-font, if this workspace has it (null otherwise: the whole cut is used, as before). */
async function subsetter() {
  try {
    return (await import("subset-font")).default;
  } catch {
    return null;
  }
}

/**
 * Writes the site's Ge'ez subset(s) into dist/fonts and returns the file names the pages use
 * (`core`, and `narrow` for a condensed site), or the bundled cuts' names when nothing could be
 * made. Throws only if the subsetter itself fails on a font it was given.
 */
export async function subsetEthiopic(dist, texts, { narrow = false } = {}) {
  const fonts = join(dist, "fonts");
  const chars = ethiopicChars(texts);
  const subset = await subsetter();
  const make = async (file, isNarrow) => {
    const source = join(fonts, file);
    if (!subset || !existsSync(source)) return { file, bytes: existsSync(source) ? readFileSync(source).length : 0, subset: false };
    const bytes = await subset(readFileSync(source), chars, { targetFormat: "woff2" });
    const name = subsetName(bytes, isNarrow);
    writeFileSync(join(fonts, name), bytes);
    return { file: name, bytes: bytes.length, subset: true };
  };
  const core = await make(CORE_FILE, false);
  return { chars: chars.length, core, ...(narrow ? { narrow: await make(NARROW_FILE, true) } : {}) };
}

/**
 * The Ge'ez @font-face rules every page carries inline (sites' CSP allows inline styles, never
 * inline scripts): the regular font, and for condensed sites the narrow heading cut and its
 * stand-in (the regular font scaled to the narrow width, so headings keep their line breaks).
 *
 * The regular font is `optional`: preloaded and small, it is nearly always there for the first
 * paint; when it isn't, the page keeps the phone's own Ge'ez font instead of swapping late, which
 * moved whole first screens (the stand-in's letters have other widths: CLS 0.163 on the café's
 * Amharic home page). The next page finds it cached. The narrow cut keeps `swap`: its stand-in is
 * the regular font scaled to the same width, so its swap moves nothing.
 */
export function fontFaceCss(base, files) {
  const url = (f) => `url(${base}fonts/${f}) format("woff2")`;
  const rules = [`@font-face{font-family:"Noto Sans Ethiopic";src:${url(files.core)};font-weight:400 700;font-display:optional;unicode-range:U+1200-137F}`];
  if (files.narrow) {
    rules.push(`@font-face{font-family:"Noto Sans Ethiopic Narrow";src:${url(files.narrow)};font-weight:700 900;font-display:swap;unicode-range:U+1200-137F}`);
    rules.push(`@font-face{font-family:"Noto Sans Ethiopic Narrow Fallback";src:${url(files.core)};font-weight:400 700;size-adjust:80%;font-display:optional;unicode-range:U+1200-137F}`);
  }
  return `<style>${rules.join("")}</style>`;
}
