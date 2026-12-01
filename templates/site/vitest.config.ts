import { defineConfig } from "vitest/config";
import { customSections } from "./scripts/custom-sections";

export default defineConfig({ plugins: [customSections()], test: { include: ["test/**/*.test.ts", "test/**/*.test.tsx"] } });
