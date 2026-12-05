import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { chunkFileNames, customSections } from "./scripts/custom-sections";
import { onlyUsedStyles } from "./scripts/only-used-styles";
import { previewFromBuild } from "./scripts/preview-from-build";
import { rendererAliases, siteRenderer } from "./scripts/renderer";

// Preact (preact/compat) renders and hydrates the site unless GOJO_SITE_RENDERER=react
// (scripts/renderer.ts): the same aliases for the client, utility and server builds.
const renderer = siteRenderer();

export default defineConfig(({ mode }) => ({
  // React's plugin only for React (its Fast Refresh runtime is React's); with Preact a changed file
  // reloads the preview page.
  plugins: [previewFromBuild(), onlyUsedStyles(), customSections(), ...(renderer === "react" ? [react()] : []), tailwindcss()],
  resolve: { alias: rendererAliases(renderer) },
  server: { port: 5173, strictPort: true, allowedHosts: true },
  // No modulepreload helper: the lazy parts (the basket sheet, the order page) fetch their shared
  // order API chunk in parallel themselves (components/Order.tsx), and the order page's prerendered
  // HTML preloads both (scripts/prerender.mjs, from the manifest); special sections' chunks are
  // preloaded on the pages that show them (same script). Custom chunks are named custom-<id>-<hash>.js.
  // `--mode utility` builds the order and booking pages' own small script (src/utility.tsx) into
  // the same dist/ after the main build, with its own manifest.
  build:
    mode === "utility"
      ? { target: "es2020", cssMinify: true, modulePreload: false, manifest: ".vite/utility-manifest.json", emptyOutDir: false, rolldownOptions: { input: "utility.html", output: { chunkFileNames } } }
      : { target: "es2020", cssMinify: true, modulePreload: false, manifest: true, rolldownOptions: { output: { chunkFileNames } } },
}));
