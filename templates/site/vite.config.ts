import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { chunkFileNames, customSections } from "./scripts/custom-sections";
import { onlyUsedStyles } from "./scripts/only-used-styles";

export default defineConfig({
  plugins: [onlyUsedStyles(), customSections(), react(), tailwindcss()],
  server: { port: 5173, strictPort: true, allowedHosts: true },
  // No modulepreload helper: the lazy chunks (the basket sheet, custom sections) have no CSS or shared deps to preload.
  build: { target: "es2020", cssMinify: true, modulePreload: false, rolldownOptions: { output: { chunkFileNames } } },
});
