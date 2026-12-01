import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { Plugin } from "vite";

const siteJson = fileURLToPath(new URL("../src/site.json", import.meta.url));

/** What a site without ordering gets for src/components/Order.tsx: nothing to load or run. */
const ORDER_STUB = `export const ORDER_FORM_ID = "web-order";
export function OrderProvider({ children }) { return children; }
export function AddToOrder() { return null; }`;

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
      // News posts, payment details and custom sections: only for a site with that section.
      const optional = /\/src\/sections\/(Posts|Pay|Custom)\.tsx$/.exec(id.split("?")[0]!);
      if (optional) {
        this.addWatchFile(siteJson);
        const type = optional[1]!.toLowerCase();
        return new RegExp(`"type"\\s*:\\s*"${type}"`).test(readSite()) ? null : `export function ${optional[1]}() { return null; }`;
      }
      // Ordering: the basket and its styles only for a site that takes orders.
      if (/\/src\/components\/Order\.tsx$/.test(id.split("?")[0]!)) {
        this.addWatchFile(siteJson);
        return ordering() ? null : ORDER_STUB;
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
      if (!/\/src\/components\/Art\.tsx$/.test(id.split("?")[0]!)) return null;
      this.addWatchFile(siteJson);
      const used = new Set([...readSite().matchAll(/"art"\s*:\s*"([a-z]+)"/g)].map((m) => m[1]!));
      return { code: keepUsedScenes(code, used), map: null };
    },
    handleHotUpdate({ file, server }) {
      if (file !== siteJson) return;
      for (const mod of server.moduleGraph.idToModuleMap.values()) if (mod.id && (own.test(mod.id.split("?")[0]!) || /\/src\/(components\/(pointer\.ts|art-app\.tsx|Order\.tsx|Art\.tsx)|sections\/(Posts|Pay|Custom|Detail)\.tsx|order\.css|posts\.css|detail\.css)$/.test(mod.id.split("?")[0]!))) server.reloadModule(mod);
    },
  };
}
