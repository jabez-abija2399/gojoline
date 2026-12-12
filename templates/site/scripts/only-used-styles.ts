import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Plugin } from "vite";
import { SECTION_FILES, sectionTypesOf } from "../src/sections/files.ts";

const siteJson = fileURLToPath(new URL("../src/site.json", import.meta.url));
const srcDir = fileURLToPath(new URL("../src/", import.meta.url));

/** Every .ts/.tsx file under src (for the icon names the code uses). */
export function sourceFiles(dir = srcDir): string[] {
  return readdirSync(dir, { recursive: true, encoding: "utf8" })
    .filter((f) => /\.tsx?$/.test(f))
    .map((f) => readFileSync(join(dir, f), "utf8"));
}

/** What a site without ordering gets for src/components/Order.tsx: nothing to load or run. */
const ORDER_STUB = `export const ORDER_FORM_ID = "web-order";
export function OrderProvider({ children }) { return children; }
export function AddToOrder() { return null; }
export function OrderTrackPage() { return null; }`;

/** What a site without a booking section gets for src/components/Booking.tsx (the booking page). */
const BOOKING_STUB = `export function MyBookingPage() { return null; }`;

/**
 * The drawings in src/components/Art.tsx a site doesn't name (`"art": "coffee"`) are left out of its
 * build. Each drawing is one `  name: (` … `  ),` entry in the `scenes` table.
 */
export function keepUsedScenes(source: string, used: Set<string>): string {
  const lines = source.split("\n");
  const out: string[] = [];
  let skipping = false;
  let inScenes = false;
  for (const line of lines) {
    if (line.startsWith("const scenes")) inScenes = true;
    else if (inScenes && line === "};") inScenes = false;
    const start = inScenes ? /^  ([a-z]+): \($/.exec(line) : null;
    if (start && !used.has(start[1]!)) skipping = true;
    if (!skipping) out.push(line);
    if (skipping && line === "  ),") skipping = false;
  }
  return out.join("\n");
}

/** Each section file in src/sections and the section type it draws (sections/components.ts). */
export { SECTION_FILES };

/** Whether site.json has a section of this type (a stray match only keeps code, never drops it). */
export const usesSection = (siteJson: string, type: string) => new RegExp(`"type"\\s*:\\s*"${type}"`).test(siteJson);

/**
 * What the browser build gets for src/sections/components.ts: the same table, but the sections only
 * other pages show are each their own small script, loaded before such a page hydrates
 * (src/main.tsx) and preloaded by the pages that show them (scripts/prerender.mjs), so the home
 * page doesn't carry their code. The home page's sections stay in the page script: splitting those
 * too measured heavier (each small script compresses on its own; café home page 94.4 → 97.9 KB), and
 * so do small sections (under SMALL_SECTION_BYTES of source), which stay in too.
 * The server render, the tests and the dev server use the real file (all sections in). A type whose
 * code isn't loaded draws nothing; main.tsx never hydrates then.
 */
export function lazySectionsModule(siteJson: string): string {
  const home = homeSectionTypes(siteJson);
  const used = Object.entries(SECTION_FILES).filter(([, type]) => usesSection(siteJson, type));
  // A small section costs more as a script of its own (its own request, its own compression) than it saves.
  const small = (file: string) => ALWAYS_EAGER.includes(file) || sourceSize(file) < SMALL_SECTION_BYTES;
  const eager = used.filter(([file, type]) => !home || home.has(type) || small(file));
  const lazy = used.filter(([file, type]) => home && !home.has(type) && !small(file));
  return `import { lazySections } from "./lazy.ts";
${eager.map(([file]) => `import { ${file} } from "./${file}.tsx";`).join("\n")}
const table = lazySections({
${lazy.map(([file, type]) => `  ${JSON.stringify(type)}: () => import("./${file}.tsx").then((m) => m.${file}),`).join("\n")}
}, { ${eager.map(([file, type]) => `${JSON.stringify(type)}: ${file}`).join(", ")} });
export const sectionComponents = table.sectionComponents;
export const loadSections = table.loadSections;
`;
}

/**
 * Always in the page script: special sections (their wrapper runs the runtime guard and the
 * fallback, which must be there whenever a special section's own script is).
 */
export const ALWAYS_EAGER = ["Custom"];

/** Sections whose source is smaller than this stay in the page script (About, Faq, Quote, Steps, MapEmbed...). */
export const SMALL_SECTION_BYTES = 4000;

function sourceSize(file: string): number {
  try {
    return readFileSync(join(srcDir, "sections", `${file}.tsx`), "utf8").length;
  } catch {
    return 0;
  }
}

/** The section types the home page draws (null if site.json can't be read: then every section stays in). */
export function homeSectionTypes(siteJson: string): Set<string> | null {
  try {
    const site = JSON.parse(siteJson) as { pages?: { path?: string; sections?: { type: string; fallback?: { type: string } }[] }[] };
    const home = site.pages?.find((p) => p.path === "/") ?? site.pages?.[0];
    return home?.sections ? new Set(sectionTypesOf(home.sections)) : null;
  } catch {
    return null;
  }
}

/**
 * Icon names the code draws by name (`<Icon name="phone"`, and `?? "check"` fallbacks), plus every
 * `"icon": "x"` in site.json: the rest of the icon table is left out of the build.
 */
export function usedIcons(siteJson: string, code: string[]): Set<string> {
  const used = new Set([...siteJson.matchAll(/"icon"\s*:\s*"([a-z-]+)"/g)].map((m) => m[1]!));
  for (const source of code) {
    for (const m of source.matchAll(/<Icon\b[^>]*?\sname=(?:"([a-z-]+)"|\{[^}]*?\?\?\s*"([a-z-]+)"\s*\})/g)) used.add((m[1] ?? m[2])!);
  }
  return used;
}

/** The icon table without the names not in `used` (one entry per line: `  name: [...],`). */
export function keepUsedIcons(source: string, used: Set<string>): string {
  return source
    .split("\n")
    .filter((line) => {
      const m = /^ {2}"?([a-z-]+)"?: \[/.exec(line);
      return !m || used.has(m[1]!);
    })
    .join("\n");
}

/** What a site with no prices gets for src/lib/availability.ts: nothing can be sold out. */
/** What a site without special sections gets for src/lib/custom.ts: nothing to load or look up. */
export const CUSTOM_STUB = `export function customComponent() { return undefined; }
export function registerCustom() {}
export function customIds() { return []; }
export async function loadCustom() {}
export async function prepareCustom() {}
export function whenCustomReady(_pages, go) { go(); }`;

const AVAILABILITY_STUB = `export function setSoldOut() {}
export const soldOutNow = () => new Set();
export const onSoldOut = () => () => {};
export const useSoldOut = () => false;
export const SOLD_OUT = { en: "Sold out", am: "አልቋል" };
export const soldOutMark = () => ({});
export const SoldOutLabel = () => null;`;

/**
 * A locked stylesheet without its own Ge'ez @font-face rules: each page carries them inline instead
 * (after the stylesheet, so they win), naming the site's own subset (scripts/ethiopic-font.mjs,
 * written by scripts/prerender.mjs). Only whole top-level rules whose source is exactly a bundled
 * Ge'ez file and that hold nothing but font descriptors go; nothing else in the text changes. The
 * owner's styles.css is never transformed (`LOCKED_CSS`), and the dev server keeps every rule.
 */
export function withoutEthiopicFaces(css: string): string {
  return css.replace(/(^|\n)@font-face \{\n((?: {2}[a-z-]+: [^;{}\n]+;\n)+)\}(?=\n|$)/g, (rule, start: string, body: string) => {
    const lines = body.trimEnd().split("\n").map((l) => l.trim());
    const ours =
      lines.some((l) => /^src: url\("\/fonts\/noto-sans-ethiopic-(?:core|narrow)\.woff2"\) format\("woff2"\);$/.test(l)) &&
      lines.every((l) => /^(?:font-family|src|font-weight|font-display|size-adjust|unicode-range): /.test(l));
    return ours ? start : rule;
  });
}

/** Template stylesheets the agent can't change (only src/styles.css is the owner's). */
export const LOCKED_CSS = /\/src\/(?!styles\.css$)[\w-]+\.css$/;

/** Styles that ship in their own file: only a site that uses one gets its CSS (it blocks the first paint), and only avant sites get the pointer script. */
export function onlyUsedStyles(): Plugin {
  const own = /\/src\/(grand|avant|precise|monochrome|drafting|noir|folio|estate|voyage|museum)\.css$/;
  const readSite = () => {
    try {
      return readFileSync(siteJson, "utf8");
    } catch {
      return "";
    }
  };
  const style = () => {
    try {
      return (JSON.parse(readSite()) as { theme?: { style?: string } }).theme?.style;
    } catch {
      return undefined;
    }
  };
  const ordering = () => {
    try {
      return (JSON.parse(readSite()) as { ordering?: { enabled?: boolean } }).ordering?.enabled === true;
    } catch {
      return false;
    }
  };
  let building = false;
  return {
    name: "gojoline-only-used-styles",
    enforce: "pre",
    configResolved(config) {
      building = config.command === "build";
    },
    load(id, options) {
      // The browser build: each section's code on its own (see lazySectionsModule).
      if (building && !options?.ssr && /\/src\/sections\/components\.ts$/.test(id.split("?")[0]!)) {
        this.addWatchFile(siteJson);
        return lazySectionsModule(readSite());
      }
      // The avant pointer: other sites get an empty stand-in, so its code costs them nothing.
      if (/\/src\/components\/pointer\.ts$/.test(id.split("?")[0]!)) {
        this.addWatchFile(siteJson);
        return ["avant", "folio"].includes(style() ?? "") ? null : "export function startPointer() { return () => {}; }";
      }
      // The software drawings: only for a site that shows one.
      if (/\/src\/components\/art-app\.tsx$/.test(id.split("?")[0]!)) {
        this.addWatchFile(siteJson);
        return /"art"\s*:\s*"(dashboard|mobile|chart)"/.test(readSite()) ? null : "export const appScenes = {};";
      }
      // Every section: its code only for a site that has one (sections/components.ts imports them all).
      const section = /\/src\/sections\/([A-Za-z]+)\.tsx$/.exec(id.split("?")[0]!);
      const type = section ? SECTION_FILES[section[1]!] : undefined;
      if (section && type) {
        this.addWatchFile(siteJson);
        return usesSection(readSite(), type) ? null : `export function ${section[1]}() { return null; }`;
      }
      // Special sections' loader: only for a site that has one.
      if (/\/src\/lib\/custom\.ts$/.test(id.split("?")[0]!)) {
        this.addWatchFile(siteJson);
        return usesSection(readSite(), "custom") ? null : CUSTOM_STUB;
      }
      // "Sold out" marks: only for a site that shows prices.
      if (/\/src\/lib\/availability\.ts$/.test(id.split("?")[0]!)) {
        this.addWatchFile(siteJson);
        return readSite().includes('"amountMinor"') ? null : AVAILABILITY_STUB;
      }
      // Ordering: the basket and its styles only for a site that takes orders.
      if (/\/src\/components\/Order\.tsx$/.test(id.split("?")[0]!)) {
        this.addWatchFile(siteJson);
        return ordering() ? null : ORDER_STUB;
      }
      // Bookings: the booking page and its styles only for a site with a booking section.
      if (/\/src\/components\/Booking\.tsx$/.test(id.split("?")[0]!)) {
        this.addWatchFile(siteJson);
        return usesSection(readSite(), "booking") ? null : BOOKING_STUB;
      }
      if (/\/src\/booking\.css$/.test(id.split("?")[0]!)) {
        this.addWatchFile(siteJson);
        return usesSection(readSite(), "booking") ? null : "";
      }
      // Cards' own pages: their page and styles only for a site with a card detail.
      if (/\/src\/sections\/Detail\.tsx$/.test(id.split("?")[0]!)) {
        this.addWatchFile(siteJson);
        return /"detail"\s*:\s*\{/.test(readSite()) ? null : "export function Detail() { return null; }";
      }
      if (/\/src\/detail\.css$/.test(id.split("?")[0]!)) {
        this.addWatchFile(siteJson);
        return /"detail"\s*:\s*\{/.test(readSite()) ? null : "";
      }
      // The news posts' styles: imported after design.css (keeps the layer order), empty without posts.
      if (/\/src\/posts\.css$/.test(id.split("?")[0]!)) {
        this.addWatchFile(siteJson);
        return /"type"\s*:\s*"posts"/.test(readSite()) ? null : "";
      }
      // A signature band's styles: only for a site that has one.
      if (/\/src\/signature\.css$/.test(id.split("?")[0]!)) {
        this.addWatchFile(siteJson);
        return /"signature"\s*:\s*"(tibeb|mesob)"/.test(readSite()) ? null : "";
      }
      if (/\/src\/order\.css$/.test(id.split("?")[0]!)) {
        this.addWatchFile(siteJson);
        return ordering() ? null : "";
      }
      const m = own.exec(id.split("?")[0]!);
      if (!m) return null;
      this.addWatchFile(siteJson);
      return style() === m[1] ? readFileSync(id.split("?")[0]!, "utf8") : "";
    },
    transform(code, id) {
      // The Ge'ez font rules go into the pages instead (the site's own subset).
      if (building && LOCKED_CSS.test(id.split("?")[0]!) && code.includes("noto-sans-ethiopic-")) return { code: withoutEthiopicFaces(code), map: null };
      // Only the icons this site draws.
      if (/\/src\/components\/Icon\.tsx$/.test(id.split("?")[0]!)) {
        this.addWatchFile(siteJson);
        return { code: keepUsedIcons(code, usedIcons(readSite(), sourceFiles())), map: null };
      }
      if (!/\/src\/components\/Art\.tsx$/.test(id.split("?")[0]!)) return null;
      this.addWatchFile(siteJson);
      const used = new Set([...readSite().matchAll(/"art"\s*:\s*"([a-z]+)"/g)].map((m) => m[1]!));
      return { code: keepUsedScenes(code, used), map: null };
    },
    handleHotUpdate({ file, server }) {
      if (file !== siteJson) return;
      for (const mod of server.moduleGraph.idToModuleMap.values()) if (mod.id && (own.test(mod.id.split("?")[0]!) || /\/src\/(components\/(pointer\.ts|art-app\.tsx|Order\.tsx|Booking\.tsx|Art\.tsx|Icon\.tsx)|lib\/(availability|custom)\.ts|sections\/[A-Za-z]+\.tsx|order\.css|booking\.css|posts\.css|detail\.css|signature\.css)$/.test(mod.id.split("?")[0]!))) server.reloadModule(mod);
    },
  };
}
