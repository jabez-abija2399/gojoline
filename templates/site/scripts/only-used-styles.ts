import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Plugin } from "vite";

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
export const SECTION_FILES: Record<string, string> = {
  About: "about", Booking: "booking", Cards: "cards", Contact: "contact", Cta: "cta", Faq: "faq", Form: "form", Gallery: "gallery", Give: "give", Hero: "hero",
  MapEmbed: "map", Marquee: "marquee", Menu: "menu", Pay: "pay", Posts: "posts", Quote: "quote", Reviews: "reviews", Schedule: "schedule", Services: "services",
  Stats: "stats", Steps: "steps", Tabs: "tabs", Testimonials: "testimonials", Timeline: "timeline", Custom: "custom",
};

/** Whether site.json has a section of this type (a stray match only keeps code, never drops it). */
export const usesSection = (siteJson: string, type: string) => new RegExp(`"type"\\s*:\\s*"${type}"`).test(siteJson);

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
  return {
    name: "gojoline-only-used-styles",
    enforce: "pre",
    load(id) {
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
      for (const mod of server.moduleGraph.idToModuleMap.values()) if (mod.id && (own.test(mod.id.split("?")[0]!) || /\/src\/(components\/(pointer\.ts|art-app\.tsx|Order\.tsx|Booking\.tsx|Art\.tsx|Icon\.tsx)|lib\/(availability|custom)\.ts|sections\/[A-Za-z]+\.tsx|order\.css|booking\.css|posts\.css|detail\.css)$/.test(mod.id.split("?")[0]!))) server.reloadModule(mod);
    },
  };
}
