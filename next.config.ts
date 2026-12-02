import type { NextConfig } from "next";
import { demoHeaders, securityHeaders } from "./lib/security/headers";

const nextConfig: NextConfig = {
  // Cache Components / PPR are off: a nonce-based CSP needs every page rendered per request.
  // See docs/DECISIONS.md (2026-11-14, CSP).
  poweredByHeader: false,
  // Our own server (deploy/server, Docker): a self-contained build. Vercel builds are unchanged.
  ...(process.env.NEXT_OUTPUT === "standalone" ? { output: "standalone" as const } : {}),
  // The agent reads the template guide and copies template files into sandboxes at runtime.
  // Explicit folders only: negated globs are ignored here, and the template's node_modules
  // (~90 MB) must never ship inside the app's functions.
  outputFileTracingIncludes: {
    // TypeScript's compiler and its ES library (the typed pass) for the special-section checker, which a worker thread loads from the
    // template's script at runtime (lib/custom-section/checker.ts), so tracing can't see it.
    "/**": ["./templates/site/{src,scripts,presets}/**/*", "./templates/site/public/*.svg", "./templates/site/public/fonts/*.woff2", "./templates/site/*.{json,ts,html,md}", "./node_modules/typescript/package.json", "./node_modules/typescript/lib/typescript.js", "./node_modules/typescript/lib/lib.{es,decorators}*.d.ts"],
    // The sample-photo library (templates/site/public/stock, ~20 MB) only where sites are built, previewed, published or
    // republished (lib/template/files.ts reads it at runtime: sandboxes, publish, project cards); not in the public Data API,
    // sign-in, billing or the marketing pages. ("*" stands for the [lang] segment: brackets are glob syntax here.)
    ...Object.fromEntries(
      ["/*/build", "/*/build/**", "/*/dashboard/**", "/*/admin", "/*/admin/**", "/api/projects", "/api/projects/**", "/api/admin/**", "/api/cron/**", "/api/telegram/**", "/api/test/**", "/api/showcase/**"].map((route) => [route, ["./templates/site/public/stock/**/*"]]),
    ),
  },
  outputFileTracingExcludes: {
    "/**": ["./templates/site/node_modules/**", "./templates/site/dist*/**", "./templates/site/test/**", "./templates/site/public/stock/**"],
  },
  // Sentry loads its own runtime hooks; bundling it breaks them and triples its size.
  serverExternalPackages: ["@sentry/nextjs", "@sentry/node"],
  reactStrictMode: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      // The script-light home page's script: its address carries a hash of its contents (?v=), so it never changes.
      { source: "/landing/:file(.+\\.js)", headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }] },
      // Template pictures (public/templates/) change only when the templates are re-shot: cache them a day,
      // and serve a stale copy for a week while refreshing. Pictures only, never a page or a redirect.
      {
        source: "/templates/:path(.+\\.(?:webp|png|jpe?g|avif))",
        headers: [{ key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" }],
      },
      // Telegram starter media (public/kit/telegram): the same day-long caching.
      {
        source: "/kit/:path(.+\\.(?:webp|jpe?g|mp4))",
        headers: [{ key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" }],
      },
      // The guide's video, captions and screenshots (public/guide/, made by scripts/guide-assets.mts): same caching.
      {
        source: "/guide/:path(.+\\.(?:webp|avif|mp4|vtt))",
        headers: [{ key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" }],
      },
      // Live template demos (public/demo/<id>/, built by scripts/template-demos.mjs): shown in a
      // frame on Gojoline's own preview pages only, with the same strict policy as published sites,
      // and kept out of search engines. Later entries override the same header above.
      { source: "/demo/:path*", headers: demoHeaders },
    ];
  },
  async rewrites() {
    // A demo page is a folder with an index.html; files (scripts, photos, fonts) are served as they are.
    return [
      { source: "/demo/:id", destination: "/demo/:id/index.html" },
      { source: "/demo/:id/:page*", destination: "/demo/:id/:page*/index.html" },
    ];
  },
};

export default nextConfig;
