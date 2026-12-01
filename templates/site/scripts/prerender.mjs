// Turns the client build (dist/) + SSR bundle (dist-ssr/) into static HTML for every page and language.
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { gzipSync } from "node:zlib";
import { pathToFileURL } from "node:url";

const root = process.cwd();
const dist = join(root, "dist");
const template = readFileSync(join(dist, "index.html"), "utf8");
// The order and booking pages' own small script (vite build --mode utility), when it was built.
const utilityFile = join(dist, "utility.html");
const utilityTemplate = existsSync(utilityFile) ? readFileSync(utilityFile, "utf8") : null;
rmSync(utilityFile, { force: true });
const { render, routes, siteUrl, orderEarlyScript, bookingEarlyScript, dataApiOrigin } = await import(pathToFileURL(join(root, "dist-ssr", "entry-server.js")).href);

const escapeAttr = (s) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;");

/**
 * The order and booking pages' own chunks (the page and its API code), preloaded in their HTML so
 * they arrive with the page instead of after its script runs. From Vite's manifests (the utility
 * build's when there is one), which are then removed (they aren't for visitors).
 */
const readManifest = (name) => {
  const file = join(dist, ".vite", name);
  return existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};
};
const mainManifest = readManifest("manifest.json");
const utilityManifest = readManifest("utility-manifest.json");
rmSync(join(dist, ".vite"), { recursive: true, force: true });
const pageManifest = utilityTemplate ? utilityManifest : mainManifest;
const pageTemplate = utilityTemplate ?? template;
const assetBase = /<script type="module"[^>]*\ssrc="([^"]*?)assets\//.exec(template)?.[1] ?? "/";
const chunkFiles = (manifest, key, seen = new Set()) => {
  const entry = manifest[key];
  if (!entry || seen.has(key)) return [];
  seen.add(key);
  return [entry.file, ...(entry.imports ?? []).filter((k) => !manifest[k]?.isEntry).flatMap((k) => chunkFiles(manifest, k, seen))];
};
// The Data API's address is known at build time: connect to it while the page loads.
const api = dataApiOrigin?.() ?? null;
const preconnect = api ? `<link rel="preconnect" href="${escapeAttr(api)}" crossorigin>` : "";
/** A utility page's head additions: its first request (own small file, no inline scripts under the sites' CSP), its chunks, the API connection. */
const utilityHead = (earlyName, earlyCode, keys) => {
  if (earlyCode) writeFileSync(join(dist, earlyName), earlyCode);
  const chunks = [...new Set(keys.flatMap((k) => chunkFiles(pageManifest, k)))];
  return {
    head: preconnect + (earlyCode ? `<script async fetchpriority="high" src="${assetBase}${earlyName}"></script>` : "") + chunks.map((f) => `<link rel="modulepreload" crossorigin href="${assetBase}${f}">`).join(""),
    files: [...(earlyCode ? [earlyName] : []), ...chunks.map((f) => f)],
  };
};
const preloads = {
  order: utilityHead("order-early.js", orderEarlyScript?.() ?? null, ["src/components/OrderTrack.tsx", "src/lib/order-api.ts"]),
  booking: utilityHead("booking-early.js", bookingEarlyScript?.() ?? null, ["src/components/MyBooking.tsx", "src/lib/booking-api.ts"]),
};
const urls = routes();
// Pages kept out of the sitemap (the order tracking page, the booking page).
const unlisted = new Set();
for (const url of urls) {
  const page = render(url);
  if (!page) throw new Error(`No page for ${url}`);
  if (page.noindex) unlisted.add(url);
  const own = page.preload ? pageTemplate : template;
  // The owner's own tab icon (dashboard → Settings) replaces the default one.
  const base = page.head.includes('rel="icon"') ? own.replace(/<link rel="icon" href="\/favicon\.svg"[^>]*>\s*/, "") : own;
  const preload = page.preload ? preloads[page.preload].head : "";
  const html = base
    .replace(`lang="<!--app-lang-->"`, `lang="${page.htmlAttrs.lang}" style="${escapeAttr(page.htmlAttrs.style)}"`)
    .replace("<!--app-head-->", preload ? `${page.head}\n    ${preload}` : page.head)
    .replace("<!--app-html-->", page.html);
  const file = url === "/" ? join(dist, "index.html") : join(dist, url.slice(1), "index.html");
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, html);
}

/*
 * First-load JavaScript per kind of page, gzip -9 (the CI budget reads this file, written next to
 * dist/, not in it): the page's entry script, plus for the order and booking pages the chunks they
 * preload and their early request.
 */
const gz = (files) => files.reduce((n, f) => n + gzipSync(readFileSync(join(dist, f)), { level: 9 }).length, 0);
const entryOf = (html) => /<script type="module"[^>]*\ssrc="[^"]*?(assets\/[^"]+\.js)"/.exec(html)?.[1];
const firstLoad = { main: gz([entryOf(template)].filter(Boolean)) };
for (const kind of ["order", "booking"]) {
  if (!urls.some((u) => render(u)?.preload === kind)) continue;
  firstLoad[kind] = gz([entryOf(pageTemplate), ...preloads[kind].files].filter(Boolean));
}
writeFileSync(join(root, "first-load.json"), JSON.stringify(firstLoad, null, 2) + "\n");

const base = siteUrl();
if (base) {
  const entries = urls.filter((u) => !unlisted.has(u)).map((u) => `  <url><loc>${base}${u === "/" ? "/" : u}</loc></url>`).join("\n");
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
