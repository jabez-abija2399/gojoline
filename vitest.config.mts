import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react()],
  // One React for app and template code rendered together in tests (the template has its own copy).
  resolve: { tsconfigPaths: true, dedupe: ["react", "react-dom"] },
  test: {
    environment: "node",
    include: ["**/*.test.ts", "**/*.test.tsx"],
    exclude: ["node_modules/**", "e2e/**", "templates/**", ".next/**", ".claude/**"],
    // `server-only` throws outside a React Server environment; stub it in tests.
    alias: {
      "server-only": new URL("./test/server-only-stub.ts", import.meta.url).pathname,
      // The template's build-time module of special-section loaders (scripts/custom-sections.ts).
      "virtual:gojo-custom": new URL("./test/custom-loaders-stub.ts", import.meta.url).pathname,
    },
  },
});
