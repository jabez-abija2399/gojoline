// Turns the client build (dist/) + SSR bundle (dist-ssr/) into static HTML for every page and language.
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";

const root = process.cwd();
const dist = join(root, "dist");
const template = readFileSync(join(dist, "index.html"), "utf8");
const { render, routes, siteUrl, orderEarlyScript, bookingEarlyScript } = await import(pathToFileURL(join(root, "dist-ssr", "entry-server.js")).href);

const escapeAttr = (s) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;");

/**
 * The order page's own chunks (the page and the order API code), preloaded in its HTML so they
 * arrive with the page instead of after its script runs. From Vite's manifest, which is then removed
 * (it isn't for visitors).
 */
const manifestFile = join(dist, ".vite", "manifest.json");
const manifest = existsSync(manifestFile) ? JSON.parse(readFileSync(manifestFile, "utf8")) : {};
rmSync(join(dist, ".vite"), { recursive: true, force: true });
const assetBase = /<script type="module"[^>]*\ssrc="([^"]*?)assets\//.exec(template)?.[1] ?? "/";
const chunkFiles = (key, seen = new Set()) => {
  const entry = manifest[key];
  if (!entry || seen.has(key)) return [];
  seen.add(key);
  return [entry.file, ...(entry.imports ?? []).filter((k) => !manifest[k]?.isEntry).flatMap((k) => chunkFiles(k, seen))];
};
// The order page's first request, as its own small file (no inline scripts under the sites' CSP).
const early = orderEarlyScript?.() ?? null;
if (early) writeFileSync(join(dist, "order-early.js"), early);
const trackPreload = (early ? `<script async src="${assetBase}order-early.js"></script>` : "") + [...new Set([...chunkFiles("src/components/OrderTrack.tsx"), ...chunkFiles("src/lib/order-api.ts")])]
  .map((f) => `<link rel="modulepreload" crossorigin href="${assetBase}${f}">`)
  .join("");
// The booking page likewise: its first request and its chunks (the page and the booking API code).
const bookingEarly = bookingEarlyScript?.() ?? null;
if (bookingEarly) writeFileSync(join(dist, "booking-early.js"), bookingEarly);
const bookingPreload = (bookingEarly ? `<script async src="${assetBase}booking-early.js"></script>` : "") + [...new Set([...chunkFiles("src/components/MyBooking.tsx"), ...chunkFiles("src/lib/booking-api.ts")])]
  .map((f) => `<link rel="modulepreload" crossorigin href="${assetBase}${f}">`)
  .join("");
const preloads = { order: trackPreload, booking: bookingPreload };
const urls = routes();
// Pages kept out of the sitemap (the order tracking page, the booking page).
const unlisted = new Set();
for (const url of urls) {
  const page = render(url);
  if (!page) throw new Error(`No page for ${url}`);
  if (page.noindex) unlisted.add(url);
  // The owner's own tab icon (dashboard → Settings) replaces the default one.
  const base = page.head.includes('rel="icon"') ? template.replace(/<link rel="icon" href="\/favicon\.svg"[^>]*>\s*/, "") : template;
  const preload = page.preload ? preloads[page.preload] : "";
  const html = base
    .replace(`lang="<!--app-lang-->"`, `lang="${page.htmlAttrs.lang}" style="${escapeAttr(page.htmlAttrs.style)}"`)
    .replace("<!--app-head-->", preload ? `${page.head}\n    ${preload}` : page.head)
    .replace("<!--app-html-->", page.html);
  const file = url === "/" ? join(dist, "index.html") : join(dist, url.slice(1), "index.html");
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, html);
}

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
