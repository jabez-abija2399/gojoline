import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { Plugin } from "vite";

const root = fileURLToPath(new URL("..", import.meta.url));
const siteJson = `${root}src/site.json`;
const ID = /^[a-z][a-z0-9-]{1,40}$/;

export const VIRTUAL = "virtual:gojo-custom";
const RESOLVED = `\0${VIRTUAL}`;

/** The custom sections site.json uses that have their code file (src/custom/<id>.tsx). */
export function usedCustomIds(json: string, exists: (path: string) => boolean = existsSync): string[] {
  let site: { pages?: { sections?: { type?: unknown; id?: unknown }[] }[] };
  try {
    site = JSON.parse(json) as typeof site;
  } catch {
    return [];
  }
  const ids = (site.pages ?? []).flatMap((p) => (p.sections ?? []).flatMap((s) => (s.type === "custom" && typeof s.id === "string" && ID.test(s.id) ? [s.id] : [])));
  return [...new Set(ids)].filter((id) => exists(`${root}src/custom/${id}.tsx`));
}

/** The module text: one loader per used section, so each is its own script and only pages showing it load it. */
export function loadersModule(ids: string[]): string {
  const entries = ids.map((id) => `  ${JSON.stringify(id)}: () => import(${JSON.stringify(`/src/custom/${id}.tsx`)}),`);
  return `export const customLoaders = {\n${entries.join("\n")}\n};\n`;
}

/**
 * `virtual:gojo-custom`: the loaders of the custom sections this site uses. Code files the site
 * no longer uses are left out of the build entirely.
 */
export function customSections(): Plugin {
  return {
    name: "gojoline-custom-sections",
    resolveId(id) {
      return id === VIRTUAL ? RESOLVED : null;
    },
    load(id) {
      if (id !== RESOLVED) return null;
      this.addWatchFile(siteJson);
      let json = "";
      try {
        json = readFileSync(siteJson, "utf8");
      } catch {
        // No site yet: no custom sections.
      }
      return loadersModule(usedCustomIds(json));
    },
  };
}

/** Custom sections' scripts are named for their section (assets/custom-<id>-<hash>.js) so their size can be checked. */
export function chunkFileNames(chunk: { facadeModuleId: string | null }): string {
  return chunk.facadeModuleId && /\/src\/custom\/[a-z0-9-]+\.tsx$/.test(chunk.facadeModuleId) ? "assets/custom-[name]-[hash].js" : "assets/[name]-[hash].js";
}
