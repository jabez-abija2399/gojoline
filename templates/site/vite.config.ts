import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { onlyUsedStyles } from "./scripts/only-used-styles";

export default defineConfig(({ mode }) => ({
  plugins: [onlyUsedStyles(), react(), tailwindcss()],
  server: { port: 5173, strictPort: true, allowedHosts: true },
  // No modulepreload helper: the lazy parts (the basket sheet, the order page) fetch their shared
  // order API chunk in parallel themselves (components/Order.tsx), and the order page's prerendered
  // HTML preloads both (scripts/prerender.mjs, from the manifest).
  // `--mode utility` builds the order and booking pages' own small script (src/utility.tsx) into
  // the same dist/ after the main build, with its own manifest.
  build:
    mode === "utility"
      ? { target: "es2020", cssMinify: true, modulePreload: false, manifest: ".vite/utility-manifest.json", emptyOutDir: false, rollupOptions: { input: "utility.html" } }
      : { target: "es2020", cssMinify: true, modulePreload: false, manifest: true },
}));
