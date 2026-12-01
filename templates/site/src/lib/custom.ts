import type { ComponentType } from "react";
import type { CustomSection, Page } from "./types";

/**
 * Custom sections' components (src/custom/<id>.tsx). Each is its own small script, loaded only
 * on a page that shows it: before the page is prerendered (entry-server's prepare) and before
 * the browser takes over the prerendered page (main.tsx), so both render the same thing.
 */
export type CustomComponent = ComponentType<{ content: CustomSection["content"] }>;
export type CustomLoaders = Record<string, () => Promise<{ default: unknown }>>;

const loaded = new Map<string, CustomComponent>();

export function customComponent(id: string): CustomComponent | undefined {
  return loaded.get(id);
}

/** Registers a component directly (tests, and anything already loaded). */
export function registerCustom(id: string, component: CustomComponent): void {
  loaded.set(id, component);
}

/** The custom sections a set of pages shows. */
export function customIds(pages: Pick<Page, "sections">[]): string[] {
  return [...new Set(pages.flatMap((p) => p.sections.flatMap((s) => (s.type === "custom" ? [s.id] : []))))];
}

/** Loads the given sections' scripts (those not loaded yet). A section that fails to load stays empty. */
export async function loadCustom(ids: string[], loaders: CustomLoaders): Promise<void> {
  await Promise.all(
    ids
      .filter((id) => !loaded.has(id) && loaders[id])
      .map(async (id) => {
        const mod = await loaders[id]!();
        if (typeof mod.default === "function" || (typeof mod.default === "object" && mod.default !== null)) loaded.set(id, mod.default as CustomComponent);
      }),
  );
}
