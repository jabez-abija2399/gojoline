// Turns the client build (dist/) + SSR bundle (dist-ssr/) into static HTML for every page and language.
//
// Pages are rendered in a worker thread with an empty environment, no timers, capped memory and a
// time limit per page: code written for one site (src/custom/) runs here, and nothing it does may
// read a secret or keep the build going. The bundle already holds the VITE_* values it needs.
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { gzipSync } from "node:zlib";
import { createHash } from "node:crypto";
import { fileURLToPath, pathToFileURL } from "node:url";
import { isMainThread, parentPort, Worker, workerData } from "node:worker_threads";
import { CORE_FILE, fontFaceCss, subsetEthiopic } from "./ethiopic-font.mjs";

/** Longest one page (or loading the special sections) may take to render. */
export const PAGE_MS = 10_000;
/** Most memory the renderer may use. */
export const RENDER_MB = 256;
/**
 * Where each page's Ge'ez @font-face rules go (once the site's subset is made): the end of the head,
 * after the stylesheet, so they win over the same rules in an owner's styles.css (left untouched).
 */
const FONT_MARK = "<!--ethiopic-font-->";

if (!isMainThread) {
  // The renderer: timers never fire while pages render (prerendering must end), then the bundle.
  globalThis.setTimeout = () => 0;
  globalThis.setInterval = () => 0;
  globalThis.setImmediate = () => 0;
  const { render, routes, siteUrl, prepare, orderEarlyScript, bookingEarlyScript, dataApiOrigin, isDemo } = await import(pathToFileURL(join(workerData.root, "dist-ssr", "entry-server.js")).href);
  parentPort.on("message", async (m) => {
    try {
      if (m.kind === "start") {
        await prepare();
        parentPort.postMessage({ id: m.id, result: { routes: routes(), siteUrl: siteUrl() ?? null, early: orderEarlyScript?.() ?? null, bookingEarly: bookingEarlyScript?.() ?? null, api: dataApiOrigin?.() ?? null, demo: isDemo?.() ?? false } });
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
  // The order and booking pages' own small script (vite build --mode utility), when it was built.
  const utilityFile = join(dist, "utility.html");
  const utilityTemplate = existsSync(utilityFile) ? readFileSync(utilityFile, "utf8") : null;
  rmSync(utilityFile, { force: true });
  const pageTemplate = utilityTemplate ?? template;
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
  const { routes: urls, siteUrl: base, early, bookingEarly, api, demo } = await ask({ kind: "start" }, "Loading the special sections");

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
  const pageManifest = utilityTemplate ? readManifest("utility-manifest.json") : mainManifest;
  const pageEntry = utilityTemplate ? "utility.html" : "index.html";
  rmSync(join(dist, ".vite"), { recursive: true, force: true });
  const assetBase = /<script type="module"[^>]*\ssrc="([^"]*?)assets\//.exec(template)?.[1] ?? "/";
  const chunkFiles = (key, manifest = pageManifest, seen = new Set()) => {
    const entry = manifest[key];
    if (!entry || seen.has(key)) return [];
    seen.add(key);
    return [entry.file, ...(entry.imports ?? []).filter((k) => !manifest[k]?.isEntry).flatMap((k) => chunkFiles(k, manifest, seen))];
  };
  // An entry script and the chunks it imports statically (shared with the lazy parts).
  const entryFiles = (manifest, key) => {
    const e = manifest[key];
    return e ? [e.file, ...(e.imports ?? []).flatMap((k) => chunkFiles(k, manifest))] : [];
  };
  const pageEntryFiles = entryFiles(pageManifest, pageEntry);
  // The Data API's address is known at build time: connect to it while the page loads.
  const preconnect = api ? `<link rel="preconnect" href="${escapeAttr(api)}" crossorigin>` : "";
  /**
   * A utility page's head additions: its first request (own small file, made by the renderer from the
   * site's own data; no inline scripts under the sites' CSP), its chunks, the API connection.
   */
  const utilityHead = (kind, earlyCode, keys) => {
    // In assets/ (the only scripts a published page may load) under a name that changes with its
    // content (assets are cached for a year), written only for a page that uses it.
    const earlyName = earlyCode ? `assets/${kind}-early-${createHash("sha256").update(earlyCode).digest("hex").slice(0, 8)}.js` : null;
    if (earlyName) writeFileSync(join(dist, earlyName), earlyCode);
    // The page script's own imports too (preloaded, not found one after the other).
    const chunks = [...new Set([...pageEntryFiles.slice(1), ...keys.flatMap((k) => chunkFiles(k))])];
    return {
      head: preconnect + (earlyName ? `<script async fetchpriority="high" src="${assetBase}${earlyName}"></script>` : "") + chunks.map((f) => `<link rel="modulepreload" crossorigin href="${assetBase}${f}">`).join(""),
      files: [...(earlyName ? [earlyName] : []), ...chunks],
    };
  };
  const heads = {};
  const pageHead = (kind) =>
    (heads[kind] ??=
      kind === "order"
        ? utilityHead("order", early, ["src/components/OrderTrack.tsx", "src/lib/order-api.ts"])
        : utilityHead("booking", bookingEarly, ["src/components/MyBooking.tsx", "src/lib/booking-api.ts"]));
  // Pages kept out of the sitemap (the order tracking page, the booking page).
  const unlisted = new Set();
  // A page with special sections fetches their scripts alongside the page's own, not after it.
  const assetsDir = /<script type="module" crossorigin src="([^"]*\/)index-[\w-]+\.js"/.exec(template)?.[1] ?? "/assets/";
  const customChunks = existsSync(join(dist, "assets")) ? readdirSync(join(dist, "assets")).filter((f) => /^custom-[a-z0-9-]+-[\w-]+\.js$/.test(f)) : [];
  const customFiles = (html) =>
    [...new Set([...html.matchAll(/data-custom="([a-z][a-z0-9-]{1,40})"/g)].map((m) => m[1]))]
      // Chunk names end in an 8-character hash (which may hold "-"): custom-<id>-<hash>.js.
      .flatMap((id) => customChunks.filter((f) => f.length === `custom-${id}-`.length + 11 && f.startsWith(`custom-${id}-`)))
      .map((f) => `${assetsDir.slice(assetBase.length)}${f}`);
  /*
   * A content page's scripts besides its entry, all fetched with the page instead of one after
   * another: the entry's own imports, the sections the page draws (each its own script in the
   * browser build, with what they share) and its special sections.
   */
  const mainFiles = entryFiles(mainManifest, "index.html");
  const pageScripts = (page) => [...new Set([...mainFiles.slice(1), ...(page.sections ?? []).flatMap((k) => chunkFiles(k, mainManifest)), ...customFiles(page.html)])].filter((f) => f !== mainFiles[0]);
  const preloads = (files) => files.map((f) => `<link rel="modulepreload" crossorigin href="${assetBase}${f}">`).join("");
  const kinds = new Set();
  const pages = [];
  for (const url of urls) {
    const page = await ask({ kind: "render", url }, `The page ${url}`);
    if (!page) throw new Error(`No page for ${url}`);
    if (page.noindex) unlisted.add(url);
    if (page.preload) kinds.add(page.preload);
    // The order and booking pages load their own small script.
    const own = page.preload ? pageTemplate : template;
    // The owner's own tab icon (dashboard → Settings) replaces the default one.
    const head = page.head.includes('rel="icon"') ? own.replace(/<link rel="icon" href="\/favicon\.svg"[^>]*>\s*/, "") : own;
    const extra = page.preload ? pageHead(page.preload).head : "";
    const scripts = page.preload ? [] : pageScripts(page);
    const html = head
      .replace(`lang="<!--app-lang-->"`, `lang="${page.htmlAttrs.lang}" style="${escapeAttr(page.htmlAttrs.style)}"`)
      .replace("<!--app-head-->", () => (extra ? `${page.head}\n    ${extra}` : page.head) + preloads(scripts))
      .replace("</head>", () => `${FONT_MARK}</head>`)
      .replace("<!--app-html-->", () => page.html);
    pages.push({ url, html, scripts, content: !page.preload, narrow: page.htmlAttrs.style.includes("Noto Sans Ethiopic Narrow") });
  }
  await worker.terminate();

  /*
   * The Ge'ez font: a subset with only the characters these pages and the site's scripts and styles
   * show (scripts/ethiopic-font.mjs), named by a hash of its bytes. Every page carries its
   * @font-face rules, and Amharic pages' one font preload names the subset instead of the whole cut.
   */
  const assetsPath = join(dist, "assets");
  const built = existsSync(assetsPath) ? readdirSync(assetsPath).filter((f) => /\.(js|css)$/.test(f)).map((f) => readFileSync(join(assetsPath, f), "utf8")) : [];
  // Made subsets are kept with the workspace's packages (never published), by letters and source font.
  const cacheDir = existsSync(join(root, "node_modules")) ? join(root, "node_modules", ".cache", "gojoline", "ethiopic") : undefined;
  const font = await subsetEthiopic(dist, [...pages.map((p) => p.html), ...built], { narrow: pages.some((p) => p.narrow), cacheDir });
  const faces = fontFaceCss(assetBase, { core: font.core, ...(font.narrow ? { narrow: font.narrow } : {}) });
  const wholeCut = `href="${assetBase}fonts/${CORE_FILE}"`;
  for (const { url, html } of pages) {
    const file = url === "/" ? join(dist, "index.html") : join(dist, url.slice(1), "index.html");
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, html.replace(FONT_MARK, () => faces).replaceAll(wholeCut, `href="${assetBase}fonts/${font.core.file}"`));
  }
  // The whole cuts stay published: the pages' rules use them for any Ge'ez letter the subset lacks.

  /*
   * First-load JavaScript per kind of page, gzip -9 (the CI budget reads this file, written next to
   * dist/, not in it): for content pages the heaviest page's entry script and the scripts it
   * preloads (`main`, and which page that is: `mainPage`), for the order and booking pages the same
   * with their early request. With them, the renderer this build actually used (`renderer`: its
   * server bundle renders with preact/compat or with react-dom; scripts/renderer.ts may fall back to
   * React in a workspace without Preact), whose budget CI applies (scripts/check-first-load.mjs).
   */
  const gz = (files) => files.reduce((n, f) => n + gzipSync(readFileSync(join(dist, f)), { level: 9 }).length, 0);
  const entryOf = (html) => /<script type="module"[^>]*\ssrc="[^"]*?(assets\/[^"]+\.js)"/.exec(html)?.[1];
  const entry = mainFiles[0] ?? entryOf(template);
  const ssrFile = join(root, "dist-ssr", "entry-server.js");
  const renderer = existsSync(ssrFile) && /["']preact\/compat\/server["']/.test(readFileSync(ssrFile, "utf8")) ? "preact" : "react";
  const firstLoad = { renderer, main: 0, mainPage: "" };
  for (const p of pages.filter((p) => p.content)) {
    const bytes = gz([entry, ...p.scripts].filter(Boolean));
    if (bytes > firstLoad.main || !firstLoad.mainPage) Object.assign(firstLoad, { main: bytes, mainPage: p.url });
  }
  for (const kind of kinds) firstLoad[kind] = gz([...new Set([entryOf(pageTemplate), ...pageHead(kind).files].filter(Boolean))]);
  writeFileSync(join(root, "first-load.json"), JSON.stringify(firstLoad, null, 2) + "\n");

  if (demo) {
    // A free demo the business hasn't claimed: crawlers may read it (so they see every page's
    // noindex), but there's no sitemap to invite them.
    writeFileSync(join(dist, "robots.txt"), "User-agent: *\nAllow: /\n");
  } else if (base) {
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
  console.log(`Prerendered ${urls.length} page(s). Ge'ez font: ${font.core.subset ? `${font.chars} characters, ${font.core.bytes} B` : "the whole cut"}.`);
}
