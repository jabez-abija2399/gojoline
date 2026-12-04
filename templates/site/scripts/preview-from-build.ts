import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import { extname, join, normalize, sep } from "node:path";
import type { Plugin } from "vite";

/**
 * The builder's preview from the last finished build, not from Vite's development modules.
 *
 * A development preview loads about a hundred small files one by one; on a slow or unsteady
 * connection (most of our owners', far from the server) some never arrive and the page stays
 * blank. After every successful build, scripts/preview-snapshot.mjs copies dist/ to SNAPSHOT_DIR;
 * this serves that copy: a few files, the same ones a published site loads.
 *
 * The copy is used only while no source file is newer than it. Files written without a build
 * (a restored version, a new look) make it stale, and the live development server answers again
 * until the next build, so the preview never shows an older site.
 */
export const SNAPSHOT_DIR = ".gojo-preview";
/** Written last into a finished copy: its time is the copy's time. */
export const SNAPSHOT_MARK = ".built";

/** Folders whose files a build turns into the site. */
const SOURCE_DIRS = ["src", "public"];
/** Vite's own paths (client, modules, file system): always the development server's. */
const VITE_PATH = /^\/(?:@|__|node_modules\/|src\/)/;

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
  ".avif": "image/avif",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".txt": "text/plain; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
  ".webmanifest": "application/manifest+json",
};

/** The newest modification time of any file under these folders (0 when there are none). */
export function newestSourceTime(root: string, dirs: string[] = SOURCE_DIRS): number {
  let newest = 0;
  const walk = (dir: string) => {
    let names: string[];
    try {
      names = readdirSync(dir);
    } catch {
      return;
    }
    for (const name of names) {
      const full = join(dir, name);
      const st = statSync(full, { throwIfNoEntry: false });
      if (!st) continue;
      if (st.isDirectory()) walk(full);
      else if (st.mtimeMs > newest) newest = st.mtimeMs;
    }
  };
  for (const d of dirs) walk(join(root, d));
  return newest;
}

/** The finished copy's time, or null when there is none to serve. */
export function snapshotTime(root: string): number | null {
  const dir = join(root, SNAPSHOT_DIR);
  const mark = statSync(join(dir, SNAPSHOT_MARK), { throwIfNoEntry: false });
  if (!mark || !existsSync(join(dir, "index.html"))) return null;
  return mark.mtimeMs;
}

/**
 * The file in the copy that answers this address, or null (the development server answers).
 * Never outside the copy; pages by their prerendered HTML; an unknown page gets the home page.
 */
export function snapshotFile(dir: string, url: string, wantsHtml: boolean): string | null {
  let path: string;
  try {
    path = decodeURIComponent(new URL(url, "http://preview.invalid").pathname);
  } catch {
    return null;
  }
  if (VITE_PATH.test(path) || path.includes("\0")) return null;
  const rel = normalize(path).replace(/^[/\\]+/, "");
  if (rel.split(/[/\\]/).includes("..")) return null;
  const base = join(dir, rel);
  if (base !== dir && !base.startsWith(dir + sep)) return null;
  const isFile = (p: string) => statSync(p, { throwIfNoEntry: false })?.isFile() === true;
  const candidates = path.endsWith("/") ? [join(base, "index.html")] : extname(path) ? [base] : [`${base}.html`, join(base, "index.html")];
  for (const c of candidates) if (isFile(c)) return c;
  if (wantsHtml && !extname(path)) return isFile(join(dir, "index.html")) ? join(dir, "index.html") : null;
  return null;
}

/** Hashed build files never change; everything else is checked again each time. */
export function cacheControl(file: string): string {
  return /[/\\]assets[/\\]/.test(file) ? "public, max-age=31536000, immutable" : "no-cache";
}

export function previewFromBuild(opts: { root?: string; now?: () => number } = {}): Plugin {
  const now = opts.now ?? Date.now;
  let checkedAt = 0;
  let fresh = false;
  return {
    name: "gojo-preview-from-build",
    apply: "serve",
    config: () => ({ server: { watch: { ignored: [`**/${SNAPSHOT_DIR}/**`, `**/${SNAPSHOT_DIR}.*/**`] } } }),
    configureServer(server) {
      const root = opts.root ?? server.config.root;
      const dir = join(root, SNAPSHOT_DIR);
      server.middlewares.use((req: IncomingMessage, res: ServerResponse, next: () => void) => {
        if ((req.method !== "GET" && req.method !== "HEAD") || !req.url) return next();
        // Whether the copy is current, looked up at most once a second (one page loads many files).
        if (now() - checkedAt > 1000) {
          checkedAt = now();
          const built = snapshotTime(root);
          fresh = built !== null && built >= newestSourceTime(root);
        }
        if (!fresh) return next();
        const file = snapshotFile(dir, req.url, String(req.headers.accept ?? "").includes("text/html"));
        if (!file) return next();
        let body: Buffer;
        try {
          body = readFileSync(file);
        } catch {
          return next();
        }
        res.statusCode = 200;
        res.setHeader("Content-Type", TYPES[extname(file).toLowerCase()] ?? "application/octet-stream");
        res.setHeader("Cache-Control", cacheControl(file));
        res.setHeader("Content-Length", String(body.length));
        res.setHeader("X-Gojo-Preview", "build");
        res.end(req.method === "HEAD" ? undefined : body);
      });
    },
  };
}
