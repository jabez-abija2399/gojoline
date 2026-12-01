// Turns the client build (dist/) + SSR bundle (dist-ssr/) into static HTML for every page and language.
//
// Pages are rendered in a worker thread with an empty environment, no timers, capped memory and a
// time limit per page: code written for one site (src/custom/) runs here, and nothing it does may
// read a secret or keep the build going. The bundle already holds the VITE_* values it needs.
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { isMainThread, parentPort, Worker, workerData } from "node:worker_threads";

/** Longest one page (or loading the special sections) may take to render. */
export const PAGE_MS = 10_000;
/** Most memory the renderer may use. */
export const RENDER_MB = 256;

if (!isMainThread) {
  // The renderer: timers never fire while pages render (prerendering must end), then the bundle.
  globalThis.setTimeout = () => 0;
  globalThis.setInterval = () => 0;
  globalThis.setImmediate = () => 0;
  const { render, routes, siteUrl, prepare, orderEarlyScript } = await import(pathToFileURL(join(workerData.root, "dist-ssr", "entry-server.js")).href);
  parentPort.on("message", async (m) => {
    try {
      if (m.kind === "start") {
        await prepare();
        parentPort.postMessage({ id: m.id, result: { routes: routes(), siteUrl: siteUrl() ?? null, early: orderEarlyScript?.() ?? null } });
      } else {
        parentPort.postMessage({ id: m.id, result: render(m.url) });
      }
    } catch (error) {
      parentPort.postMessage({ id: m.id, error: error instanceof Error ? error.message : String(error) });
    }
  });
} else {
  for (const key of Object.keys(process.env)) if (key !== "NODE_ENV") delete process.env[key];
  try {
    await main();
    process.exit(0);
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  }
}

async function main() {
  const root = process.cwd();
  const dist = join(root, "dist");
  const template = readFileSync(join(dist, "index.html"), "utf8");
  const worker = new Worker(fileURLToPath(import.meta.url), { workerData: { root }, env: { NODE_ENV: process.env.NODE_ENV ?? "production" }, resourceLimits: { maxOldGenerationSizeMb: RENDER_MB } });
  let nextId = 0;
  let failed = null;
  const waiting = new Map();
  worker.on("message", (m) => {
    const w = waiting.get(m.id);
    if (!w) return;
    waiting.delete(m.id);
    if (m.error !== undefined) w.reject(new Error(m.error));
    else w.resolve(m.result);
  });
  const stop = (why) => {
    failed = why;
    for (const w of waiting.values()) w.reject(new Error(why));
    waiting.clear();
  };
  worker.on("error", (e) => stop(`The pages could not be rendered: ${e.message}`));
  worker.on("exit", (code) => code !== 0 && stop(`The renderer stopped (it ran out of memory: ${RENDER_MB} MB). A special section makes too much; make it simpler.`));
  const ask = (message, what) =>
    new Promise((resolve, reject) => {
      if (failed) return reject(new Error(failed));
      const id = nextId++;
      const timer = setTimeout(() => {
        waiting.delete(id);
        void worker.terminate();
        reject(new Error(`${what} took longer than ${PAGE_MS / 1000} s; a special section must render at once (no long loops or work).`));
      }, PAGE_MS);
      waiting.set(id, { resolve: (v) => (clearTimeout(timer), resolve(v)), reject: (e) => (clearTimeout(timer), reject(e)) });
      worker.postMessage({ ...message, id });
    });

  // Custom sections' code, loaded before rendering (a section whose code fails here stops the build).
  const { routes: urls, siteUrl: base, early } = await ask({ kind: "start" }, "Loading the special sections");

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
  // Made by the renderer's bundle (worker) from the site's own data; written here.
  if (early) writeFileSync(join(dist, "order-early.js"), early);
  const trackPreload = (early ? `<script async src="${assetBase}order-early.js"></script>` : "") + [...new Set([...chunkFiles("src/components/OrderTrack.tsx"), ...chunkFiles("src/lib/order-api.ts")])]
    .map((f) => `<link rel="modulepreload" crossorigin href="${assetBase}${f}">`)
    .join("");
  // Pages kept out of the sitemap (the order tracking page).
  const unlisted = new Set();
  // A page with special sections fetches their scripts alongside the page's own, not after it.
  const assetsDir = /<script type="module" crossorigin src="([^"]*\/)index-[\w-]+\.js"/.exec(template)?.[1] ?? "/assets/";
  const customChunks = existsSync(join(dist, "assets")) ? readdirSync(join(dist, "assets")).filter((f) => /^custom-[a-z0-9-]+-[\w-]+\.js$/.test(f)) : [];
  const preloads = (html) =>
    [...new Set([...html.matchAll(/data-custom="([a-z][a-z0-9-]{1,40})"/g)].map((m) => m[1]))]
      // Chunk names end in an 8-character hash (which may hold "-"): custom-<id>-<hash>.js.
      .flatMap((id) => customChunks.filter((f) => f.length === `custom-${id}-`.length + 11 && f.startsWith(`custom-${id}-`)))
      .map((f) => `<link rel="modulepreload" crossorigin href="${assetsDir}${f}">`)
      .join("");
  for (const url of urls) {
    const page = await ask({ kind: "render", url }, `The page ${url}`);
    if (!page) throw new Error(`No page for ${url}`);
    if (page.noindex) unlisted.add(url);
    // The owner's own tab icon (dashboard → Settings) replaces the default one.
    const head = page.head.includes('rel="icon"') ? template.replace(/<link rel="icon" href="\/favicon\.svg"[^>]*>\s*/, "") : template;
    const html = head
      .replace(`lang="<!--app-lang-->"`, `lang="${page.htmlAttrs.lang}" style="${escapeAttr(page.htmlAttrs.style)}"`)
      .replace("<!--app-head-->", () => (page.noindex && trackPreload ? `${page.head}\n    ${trackPreload}` : page.head) + preloads(page.html))
      .replace("<!--app-html-->", () => page.html);
    const file = url === "/" ? join(dist, "index.html") : join(dist, url.slice(1), "index.html");
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, html);
  }
  await worker.terminate();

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
}
