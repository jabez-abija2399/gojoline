import type { ComponentType } from "react";

/*
 * The browser build's section table (scripts/only-used-styles.ts swaps sections/components.ts for a
 * module that builds one from the sections the site uses): the sections only other pages than the
 * home page show are each their own small script, loaded before such a page hydrates (src/main.tsx)
 * and preloaded by every page that shows them (scripts/prerender.mjs).
 */

// Each section's component takes its own section type; the table hands them out by type.
type AnySection = ComponentType<any>;

/**
 * A section table: `eager` components are in from the start (the home page's, in the page
 * script), the others arrive with `loadSections`; one not loaded yet draws nothing.
 */
export function lazySections(loaders: Record<string, () => Promise<AnySection>>, eager: Record<string, AnySection> = {}) {
  const loaded: Record<string, AnySection> = { ...eager };
  const Missing = () => null;
  return {
    sectionComponents: new Proxy(loaded, { get: (table, type: string) => table[type] ?? Missing }),
    /** Loads these types' code (once each); false if any couldn't load (the page then stays as prerendered). */
    loadSections: (types: readonly string[]): Promise<boolean> =>
      Promise.all(types.map((t) => (loaded[t] || !loaders[t] ? undefined : loaders[t]().then((c) => void (loaded[t] = c))))).then(
        () => true,
        () => false,
      ),
  };
}
