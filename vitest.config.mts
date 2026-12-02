import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";
import { rendererAliases } from "./templates/site/scripts/renderer.ts";

/**
 * Tests that draw and hydrate the site template's pages in a DOM: they run with the renderer the
 * published sites use (Preact through preact/compat, templates/site/scripts/renderer.ts), not the
 * app's React. Everything else (the app, and template code that only renders to strings) runs with React.
 */
const SITE_RENDERED = ["lib/reviews/hydration.test.tsx", "lib/custom-section/runtime-guard.test.tsx", "test/site-early-status.test.tsx", "test/site-hydration.test.tsx", "test/site-script-urls.test.tsx"];

export default defineConfig({
  plugins: [react()],
  // One React for app and template code rendered together in tests (the template has its own copy).
  resolve: { tsconfigPaths: true, dedupe: ["react", "react-dom"] },
  test: {
    environment: "node",
    // `server-only` throws outside a React Server environment; stub it in tests.
    alias: {
      "server-only": new URL("./test/server-only-stub.ts", import.meta.url).pathname,
      // The template's build-time module of special-section loaders (scripts/custom-sections.ts).
      "virtual:gojo-custom": new URL("./test/custom-loaders-stub.ts", import.meta.url).pathname,
    },
    projects: [
      {
        extends: true,
        test: {
          name: "app",
          include: ["**/*.test.ts", "**/*.test.tsx"],
          exclude: ["node_modules/**", "e2e/**", "templates/**", ".next/**", ".claude/**", ...SITE_RENDERED],
        },
      },
      {
        extends: true,
        // One Preact for the tests and the template's code (the template may have its own copy installed).
        resolve: { alias: rendererAliases("preact", false), dedupe: ["preact", "preact-render-to-string"] },
        test: { name: "site", include: SITE_RENDERED },
      },
    ],
  },
});
