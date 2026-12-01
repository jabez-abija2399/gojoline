import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Template sources drop fields by naming them: ({ description, ...card }) => card.
  { files: ["scripts/presets/**"], rules: { "@typescript-eslint/no-unused-vars": ["warn", { ignoreRestSiblings: true }] } },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Built from lib/landing/lite/client by scripts/build-lite.mjs.
    "public/landing/home.js",
    // Not app code: brand build scripts, the generated-site template (own lint), reports.
    "brand/**",
    "templates/**",
    // Built template demos (scripts/template-demos.mjs).
    "public/demo/**",
    // Scratch scripts (git-ignored).
    "scripts/.tmp/**",
    "playwright-report/**",
    "test-results/**",
    "coverage/**",
    ".lighthouseci/**",
    // Agent worktrees (other branches checked out under .claude/worktrees).
    ".claude/**",
  ]),
]);

export default eslintConfig;
