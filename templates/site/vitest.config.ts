import { defineConfig } from "vitest/config";
import { customSections } from "./scripts/custom-sections";
import { rendererAliases, siteRenderer } from "./scripts/renderer";

// The tests render with the site's renderer (Preact unless GOJO_SITE_RENDERER=react, scripts/renderer.ts).
export default defineConfig({ plugins: [customSections()], resolve: { alias: rendererAliases(siteRenderer()) }, test: { include: ["test/**/*.test.ts", "test/**/*.test.tsx"] } });
