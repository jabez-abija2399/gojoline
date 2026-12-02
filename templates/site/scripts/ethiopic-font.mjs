// The Ge'ez font a published site ships: a subset of Noto Sans Ethiopic with only the characters
// the site shows, made at build time (scripts/prerender.mjs) from the bundled core cut.
//
// The pages name the font "Gojo Ethiopic" (lib/theme.ts); the locked stylesheets' own rule for it (the
// live preview's) is left out of the build (scripts/only-used-styles.ts) and every page gets the
// rules inline instead (`fontFaceCss`), naming the subset file, whose name holds a hash of its
// bytes (fonts are cached for 30 days; the same letters give the same bytes, so a republish that
// adds no letter keeps the name), and the whole cut for any other letter. Without `subset-font`
// (an older workspace image) or the core file, the rules name the whole core cut, as before.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

/** The bundled cuts (public/fonts): core (regular to bold) and the narrow heading cut of condensed sites. */
export const CORE_FILE = "noto-sans-ethiopic-core.woff2";
export const NARROW_FILE = "noto-sans-ethiopic-narrow.woff2";

/**
 * Always kept, whatever the content: Ethiopic punctuation (፡ ። ፣ ፤ ፥ ፦ ፧ ፨), and the Ethiopic
 * numerals 1 to 10 and 20 that the styles' `ethiopic-numeric` counters draw (avant, voyage, chapters).
 */
export const ALWAYS = "፠፡።፣፤፥፦፧፨፩፪፫፬፭፮፯፰፱፲፳";

/**
 * The letters of every Amharic date and time the browser writes at runtime (DateLine, booking
 * days, "updated at"): month and weekday names in the Gregorian, Ethiopian and Islamic calendars,
 * eras and AM/PM words, as Node's ICU wrote them on 2026-12-02. A backstop for `dateLetters`.
 */
export const DATE_LETTERS = "ሀሂህሊላሌልሐሑሕመሙሚማሜምሣሥረሩሪርሰሳሴስሸሻቂቅበቡቢባብቦቬተቲታቴትቶችኅነኔንኖኞአኤእኦከካክኺወዋዑዓዕዙዝየያይደዲዳድጀጁጃገጉጋግጥጳፈፌፕ፣";

const CALENDARS = ["gregory", "ethiopic", "islamic-umalqura", "islamic", "coptic"];
const DATE_FORMATS = [{ dateStyle: "full" }, { dateStyle: "long" }, { dateStyle: "medium" }, { month: "short" }, { month: "long" }, { weekday: "short" }, { weekday: "narrow" }, { weekday: "long", day: "numeric", month: "long" }, { timeStyle: "short" }, { hour: "numeric", dayPeriod: "long" }, { era: "long", year: "numeric" }, { era: "short", year: "numeric" }];

/** Every Amharic date and time string of a year (and every hour) in each calendar, from this Node's Intl. */
export function amharicDateStrings() {
  const out = [];
  for (const calendar of CALENDARS) {
    for (const options of DATE_FORMATS) {
      let format;
      try {
        format = new Intl.DateTimeFormat("am-ET", { ...options, calendar, timeZone: "UTC" });
      } catch {
        continue;
      }
      for (let day = 0; day < 400; day++) out.push(format.format(Date.UTC(2026, 0, 1) + day * 86_400_000));
    }
  }
  const time = new Intl.DateTimeFormat("am-ET", { timeStyle: "short", timeZone: "UTC" });
  for (let h = 0; h < 24; h++) out.push(time.format(Date.UTC(2026, 0, 1, h)));
  return out;
}

/** The Ge'ez letters of every Amharic date (`amharicDateStrings`) and the backstop list. */
export function dateLetters() {
  const found = new Set(DATE_LETTERS);
  for (const s of amharicDateStrings()) for (const c of s) if (c >= "\u1200" && c <= "\u137f") found.add(c);
  return [...found].join("");
}

const GEEZ = /[ሀ-፿]/gu;

/**
 * The Ge'ez characters in some built files (pages, scripts, styles), sorted, plus `ALWAYS` and
 * every letter of an Amharic date (`dateLetters`).
 * `\uXXXX` escapes are read too (a minifier may write characters that way in scripts or data).
 */
export function ethiopicChars(texts) {
  const found = new Set(ALWAYS + dateLetters());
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

/** subset-font and what reads a font's characters, if this workspace has them (null otherwise: the whole cut is used, as before). */
async function tools() {
  try {
    const [{ default: subset }, { default: fontverter }, { Blob, Face }] = await Promise.all([import("subset-font"), import("fontverter"), import("harfbuzzjs")]);
    return { subset, fontverter, Blob, Face };
  } catch {
    return null;
  }
}

/** A CSS unicode-range for some code points ("U+1200-1206,U+1208"). */
export function unicodeRange(points) {
  const sorted = [...new Set(points)].sort((a, b) => a - b);
  const out = [];
  for (let i = 0; i < sorted.length; i++) {
    let j = i;
    while (j + 1 < sorted.length && sorted[j + 1] === sorted[j] + 1) j++;
    const hex = (n) => n.toString(16).toUpperCase();
    out.push(i === j ? `U+${hex(sorted[i])}` : `U+${hex(sorted[i])}-${hex(sorted[j])}`);
    i = j;
  }
  return out.join(",");
}

/** The Ge'ez block's code points a subset doesn't cover (the whole cut draws those). */
export function restOfBlock(points) {
  const have = new Set(points);
  const rest = [];
  for (let c = 0x1200; c <= 0x137f; c++) if (!have.has(c)) rest.push(c);
  return rest;
}

/**
 * Writes the site's Ge'ez subset(s) into dist/fonts and returns, for each cut, the file the pages
 * use, the code points it draws (`points`, exactly what the subset holds) and whether it is a
 * subset (then the whole cut stays published for any other letter). Without the tools, the
 * bundled file or a working subsetter (any error), the whole cut alone: a font problem never fails
 * a publish. Subsets are kept in `cacheDir` by the letters and the source font, so a republish
 * that adds no letter makes nothing again.
 */
export async function subsetEthiopic(dist, texts, { narrow = false, cacheDir } = {}) {
  const fonts = join(dist, "fonts");
  const chars = ethiopicChars(texts);
  const t = await tools();
  const make = async (file, isNarrow) => {
    const source = join(fonts, file);
    const whole = { file, bytes: existsSync(source) ? readFileSync(source).length : 0, subset: false, points: null };
    if (!t || !existsSync(source)) return whole;
    try {
      const font = readFileSync(source);
      const key = createHash("sha256").update(chars).update("\0").update(font).digest("hex").slice(0, 32);
      const cached = cacheDir ? join(cacheDir, `${key}.json`) : null;
      let made = null;
      try {
        made = cached && existsSync(cached) ? JSON.parse(readFileSync(cached, "utf8")) : null;
      } catch {
        made = null;
      }
      if (!made) {
        const sfnt = await t.subset(font, chars, { targetFormat: "sfnt" });
        const points = [...new t.Face(new t.Blob(sfnt), 0).collectUnicodes()].filter((c) => c >= 0x1200 && c <= 0x137f);
        made = { points, woff2: Buffer.from(await t.fontverter.convert(sfnt, "woff2")).toString("base64") };
        if (cached) {
          try {
            mkdirSync(cacheDir, { recursive: true });
            writeFileSync(cached, JSON.stringify(made));
          } catch {
            // A cache that can't be written only means the next build makes it again.
          }
        }
      }
      const bytes = Buffer.from(made.woff2, "base64");
      const name = subsetName(bytes, isNarrow);
      writeFileSync(join(fonts, name), bytes);
      return { file: name, bytes: bytes.length, subset: true, points: made.points, whole: file };
    } catch (error) {
      console.warn(`Ge'ez subset not made (${error instanceof Error ? error.message : String(error)}); the whole cut is used.`);
      return whole;
    }
  };
  const core = await make(CORE_FILE, false);
  return { chars: chars.length, core, ...(narrow ? { narrow: await make(NARROW_FILE, true) } : {}) };
}

const BLOCK = "U+1200-137F";

/**
 * The Ge'ez @font-face rules every page carries inline at the end of its head (sites' CSP allows
 * inline styles, never inline scripts), for the families the pages' font stacks name (lib/theme.ts):
 *
 * - "Gojo Ethiopic", first in Amharic stacks: the site's subset for exactly the letters it holds,
 *   `optional`. Preloaded on Amharic pages; when it is there for the first paint it is used,
 *   otherwise the page keeps the next font in the stack for that view (no late swap, no shift: CLS
 *   0.163 on the café's Amharic home page with `swap`) and the next page has it cached.
 * - the device's own Ge'ez font next ("Gojo Ethiopic Local", design.css: Noto Sans Ethiopic, Kefa,
 *   Ebrima, Nyala or Abyssinica SIL by their local names): what phones show when the web font isn't
 *   ready, with no shift when it arrives.
 * - "Gojo Ethiopic Swap" last, for a device with no Ge'ez font at all: the same subset (the same
 *   file, no second download) and the whole cut for every other Ge'ez letter (a banner or a
 *   customer's words added after the publish), `swap`, so such a device never shows empty boxes.
 * - for condensed sites, the narrow heading cut (subset and whole cut, `swap`) and its stand-in:
 *   the site's subset at the narrow cut's width (91%, measured over Amharic headings), `optional`.
 */
export function fontFaceCss(base, files) {
  const url = (f) => `url(${base}fonts/${f}) format("woff2")`;
  const rule = (family, file, weight, display, range, extra = "") => `@font-face{font-family:"${family}";src:${url(file)};font-weight:${weight};${extra}font-display:${display};unicode-range:${range}}`;
  const own = (family, cut, weight, display, extra) => rule(family, cut.file, weight, display, cut.points ? unicodeRange(cut.points) : BLOCK, extra);
  const rest = (family, cut, weight, extra) => (cut.points && restOfBlock(cut.points).length ? [rule(family, cut.whole, weight, "swap", unicodeRange(restOfBlock(cut.points)), extra)] : []);
  const rules = [own("Gojo Ethiopic", files.core, "400 700", "optional"), own("Gojo Ethiopic Swap", files.core, "400 700", "swap"), ...rest("Gojo Ethiopic Swap", files.core, "400 700")];
  if (files.narrow) {
    rules.push(own("Noto Sans Ethiopic Narrow", files.narrow, "700 900", "swap"), ...rest("Noto Sans Ethiopic Narrow", files.narrow, "700 900"));
    rules.push(own("Noto Sans Ethiopic Narrow Fallback", files.core, "400 700", "optional", "size-adjust:91%;"));
  }
  return `<style>${rules.join("")}</style>`;
}
