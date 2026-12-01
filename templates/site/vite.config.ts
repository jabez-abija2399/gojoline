import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { onlyUsedStyles } from "./scripts/only-used-styles";

export default defineConfig({
  plugins: [onlyUsedStyles(), react(), tailwindcss()],
  server: { port: 5173, strictPort: true, allowedHosts: true },
  // No modulepreload helper: the lazy parts (the basket sheet, the order page) fetch their shared
  // order API chunk in parallel themselves (components/Order.tsx), and the order page's prerendered
  // HTML preloads both (scripts/prerender.mjs, from the manifest).
  build: { target: "es2020", cssMinify: true, modulePreload: false, manifest: true },
});
