import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import type { Alias } from "vite";

/**
 * Which library renders and hydrates the published site: Preact through preact/compat (the
 * default since 2026-12-02: react-dom alone was about 61 KB gzip of a ~90 KB page script), or React.
 * The code is written against React's API either way (`import … from "react"`); the aliases below
 * point those imports at preact/compat for every build (client, utility, server render) and for the
 * tests, so the server's markup and the browser's hydration come from the same renderer.
 *
 * Rollback to React: set `GOJO_SITE_RENDERER=react` for one build, or change DEFAULT_RENDERER to
 * "react" for every build (docs/DECISIONS.md, 2026-12-02). React and react-dom stay installed.
 */
export type Renderer = "preact" | "react";

export const DEFAULT_RENDERER: Renderer = "preact";

const require = createRequire(import.meta.url);

/** Whether a package resolves from the template (a workspace image built before Preact was added lacks it). */
function installed(name: string): boolean {
  try {
    require.resolve(`${name}/package.json`);
    return true;
  } catch {
    return false;
  }
}

/**
 * The renderer for this build: GOJO_SITE_RENDERER when set, else DEFAULT_RENDERER. Preact without
 * its packages installed (an old workspace snapshot) builds with React and says so, rather than failing.
 */
export function siteRenderer(env: Record<string, string | undefined> = process.env, has: (name: string) => boolean = installed): Renderer {
  const asked = env.GOJO_SITE_RENDERER === "react" || env.GOJO_SITE_RENDERER === "preact" ? env.GOJO_SITE_RENDERER : DEFAULT_RENDERER;
  if (asked === "preact" && !(has("preact") && has("preact-render-to-string"))) {
    console.warn("gojoline: preact is not installed in this workspace; building the site with React (npm ci updates it).");
    return "react";
  }
  return asked;
}

const JSX_RUNTIME = fileURLToPath(new URL("../src/lib/preact-jsx.ts", import.meta.url));
const CHECKED_CLIENT = fileURLToPath(new URL("../src/lib/hydration-check.ts", import.meta.url));

/**
 * React's module names → preact/compat's. Exact matches only, so "react-foo" is never touched.
 * `check` (GOJO_HYDRATION_CHECK=1, test builds only) hydrates with src/lib/hydration-check.ts,
 * which logs any difference between a page's markup and what hydrates.
 */
export function rendererAliases(renderer: Renderer, check = process.env.GOJO_HYDRATION_CHECK === "1"): Alias[] {
  if (renderer === "react") return [];
  return [
    { find: /^react$/, replacement: "preact/compat" },
    { find: /^react-dom$/, replacement: "preact/compat" },
    { find: /^react-dom\/client$/, replacement: check ? CHECKED_CLIENT : "preact/compat/client" },
    { find: /^react-dom\/server$/, replacement: "preact/compat/server" },
    { find: /^react-dom\/test-utils$/, replacement: "preact/test-utils" },
    // preact/compat's JSX runtime, without React-only props (src/lib/preact-jsx.ts).
    { find: /^react\/jsx-(dev-)?runtime$/, replacement: JSX_RUNTIME },
  ];
}
