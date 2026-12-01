// Turns the client build (dist/) + SSR bundle (dist-ssr/) into static HTML for every page and language.
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";

// The pages are rendered with an empty environment: the bundle already holds the VITE_* values it
// needs (Vite inlines them), and code written for one site (src/custom/) runs in this process, so
// nothing else (a token, a path, the builder's settings) may be readable here.
for (const key of Object.keys(process.env)) if (key !== "NODE_ENV") delete process.env[key];

const root = process.cwd();
const dist = join(root, "dist");
const template = readFileSync(join(dist, "index.html"), "utf8");
const { render, routes, siteUrl, prepare } = await import(pathToFileURL(join(root, "dist-ssr", "entry-server.js")).href);
// Custom sections' code, loaded before rendering (a section whose code fails here stops the build).
await prepare();

const escapeAttr = (s) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;");

// A page with special sections fetches their scripts alongside the page's own, not after it.
const assetsDir = /<script type="module" crossorigin src="([^"]*\/)index-[\w-]+\.js"/.exec(template)?.[1] ?? "/assets/";
const customChunks = existsSync(join(dist, "assets")) ? readdirSync(join(dist, "assets")).filter((f) => /^custom-[a-z0-9-]+-[\w-]+\.js$/.test(f)) : [];
const preloads = (html) =>
  [...new Set([...html.matchAll(/data-custom="([a-z][a-z0-9-]{1,40})"/g)].map((m) => m[1]))]
    // Chunk names end in an 8-character hash (which may hold "-"): custom-<id>-<hash>.js.
    .flatMap((id) => customChunks.filter((f) => f.length === `custom-${id}-`.length + 11 && f.startsWith(`custom-${id}-`)))
    .map((f) => `<link rel="modulepreload" crossorigin href="${assetsDir}${f}">`)
    .join("");
const urls = routes();
for (const url of urls) {
  const page = render(url);
  if (!page) throw new Error(`No page for ${url}`);
  // The owner's own tab icon (dashboard → Settings) replaces the default one.
  const base = page.head.includes('rel="icon"') ? template.replace(/<link rel="icon" href="\/favicon\.svg"[^>]*>\s*/, "") : template;
  const html = base
    .replace(`lang="<!--app-lang-->"`, `lang="${page.htmlAttrs.lang}" style="${escapeAttr(page.htmlAttrs.style)}"`)
    .replace("<!--app-head-->", () => page.head + preloads(page.html))
    .replace("<!--app-html-->", page.html);
  const file = url === "/" ? join(dist, "index.html") : join(dist, url.slice(1), "index.html");
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, html);
}

const base = siteUrl();
if (base) {
  const entries = urls.map((u) => `  <url><loc>${base}${u === "/" ? "/" : u}</loc></url>`).join("\n");
  writeFileSync(join(dist, "sitemap.xml"), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${entries}\n</urlset>\n`);
  writeFileSync(join(dist, "robots.txt"), `User-agent: *\nAllow: /\nSitemap: ${base}/sitemap.xml\n`);
} else {
  writeFileSync(join(dist, "robots.txt"), "User-agent: *\nAllow: /\n");
}

// The published site carries only the sample photos it uses, not the whole library.
const stockDir = join(dist, "stock");
if (existsSync(stockDir)) {
  const siteJson = readFileSync(join(root, "src", "site.json"), "utf8");
  const used = new Set([...siteJson.matchAll(/\/stock\/([a-z0-9-]+)\.webp/g)].flatMap((m) => [`${m[1]}.webp`, `${m[1]}-320.webp`, `${m[1]}-480.webp`, `${m[1]}-1600.webp`]));
  for (const file of readdirSync(stockDir)) if (!used.has(file)) rmSync(join(stockDir, file));
}

rmSync(join(root, "dist-ssr"), { recursive: true, force: true });
console.log(`Prerendered ${urls.length} page(s).`);
