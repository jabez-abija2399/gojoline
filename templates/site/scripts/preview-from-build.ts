import { existsSync, lstatSync, readFileSync, realpathSync, statSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import { extname, join, normalize, sep } from "node:path";
import type { Plugin } from "vite";
import { inputFingerprint } from "./preview-fingerprint.mjs";

/**
 * The builder's preview from the last finished build, not from Vite's development modules.
 *
 * A development preview loads about a hundred small files one by one; on a slow or unsteady
 * connection (most of our owners', far from the server) some never arrive and the page stays
 * blank. After every successful build, scripts/preview-snapshot.mjs copies dist/ to SNAPSHOT_DIR;
 * this serves that copy: a few files, the same ones a published site loads.
 *
 * The copy's pages are used only while what it was built from still matches the workspace
 * (scripts/preview-fingerprint.mjs, checked on every page request). Files written without a build
 * (a restored version, a new look) make it stale, and the live development server answers again
 * until the next build, so the preview never shows an older site. Its hashed files under /assets/
 * are always served when they exist: a page that started loading from the copy finishes whole.
 */
export const SNAPSHOT_DIR = ".gojo-preview";
/** Written last into a finished copy: the fingerprint of what it was built from. */
export const SNAPSHOT_MARK = ".built";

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

/** The fingerprint the finished copy was built from, or null when there is no copy to serve. */
export function snapshotFingerprint(root: string): string | null {
  const dir = join(root, SNAPSHOT_DIR);
  if (!existsSync(join(dir, "index.html"))) return null;
  try {
    return readFileSync(join(dir, SNAPSHOT_MARK), "utf8").trim() || null;
  } catch {
    return null;
  }
}

/** Whether the copy was built from exactly what the workspace holds now. */
export function snapshotIsCurrent(root: string, memo?: Map<string, { size: number; mtimeMs: number; hash: string }>): boolean {
  const built = snapshotFingerprint(root);
  try {
    return built !== null && built === inputFingerprint(root, memo);
  } catch {
    // Unreadable workspace files: the development server answers, as without a copy.
    return false;
  }
}

/**
 * The file in the copy that answers this address, or null (the development server answers).
 * Never outside the copy; pages by their prerendered HTML; an unknown page gets the home page of
 * its language (/am/… the Amharic one), as the site's own links would lead.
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
  // A regular file inside the copy only: never a link, whatever it points to.
  const isFile = (p: string) => {
    const st = lstatSync(p, { throwIfNoEntry: false });
    if (!st?.isFile()) return false;
    try {
      const real = realpathSync(p);
      const top = realpathSync(dir);
      return real.startsWith(top + sep);
    } catch {
      return false;
    }
  };
  const candidates = path.endsWith("/") ? [join(base, "index.html")] : extname(path) ? [base] : [`${base}.html`, join(base, "index.html")];
  for (const c of candidates) if (isFile(c)) return c;
  if (wantsHtml && !extname(path)) {
    const first = rel.split(/[/\\]/)[0] ?? "";
    const langHome = /^[a-z]{2}$/.test(first) ? join(dir, first, "index.html") : null;
    if (langHome && isFile(langHome)) return langHome;
    return isFile(join(dir, "index.html")) ? join(dir, "index.html") : null;
  }
  return null;
}

/**
 * Words still to be filled ("[your question]") are marked in the preview (src/lib/placeholder-marks.ts,
 * a dev-only part the build leaves out): added to every page served from the copy. Never published.
 */
export const PLACEHOLDER_MARKS = `<script type="module">import("/src/lib/placeholder-marks.ts").then((m) => m.markPlaceholders());</script>`;

export function withPlaceholderMarks(html: string): string {
  return html.includes("</body>") ? html.replace("</body>", `${PLACEHOLDER_MARKS}</body>`) : html + PLACEHOLDER_MARKS;
}

/** Hashed build files never change; everything else is checked again each time. */
export function cacheControl(file: string): string {
  return /[/\\]assets[/\\]/.test(file) ? "public, max-age=31536000, immutable" : "no-cache";
}

export function previewFromBuild(opts: { root?: string; now?: () => number; watchMs?: number } = {}): Plugin {
  const now = opts.now ?? Date.now;
  const memo = new Map<string, { size: number; mtimeMs: number; hash: string }>();
  let checkedAt = 0;
  let fresh = false;
  return {
    name: "gojo-preview-from-build",
    apply: "serve",
    config: () => ({ server: { watch: { ignored: [`**/${SNAPSHOT_DIR}/**`, `**/${SNAPSHOT_DIR}.*/**`] } } }),
    configureServer(server) {
      const root = opts.root ?? server.config.root;
      const dir = join(root, SNAPSHOT_DIR);
      // A development page open when a build makes the copy current is told so, and moves to the
      // copy when the owner is idle (src/lib/preview-switch.ts).
      let lastMark = snapshotFingerprint(root);
      const timer = setInterval(() => {
        const mark = snapshotFingerprint(root);
        if (mark && mark !== lastMark && snapshotIsCurrent(root, memo)) server.ws.send({ type: "custom", event: "gojo:copy-ready" });
        lastMark = mark;
      }, opts.watchMs ?? 1000);
      timer.unref?.();
      server.httpServer?.once("close", () => clearInterval(timer));
      server.middlewares.use((req: IncomingMessage, res: ServerResponse, next: () => void) => {
        if ((req.method !== "GET" && req.method !== "HEAD") || !req.url) return next();
        const path = req.url.split(/[?#]/)[0] ?? "";
        const wantsHtml = String(req.headers.accept ?? "").includes("text/html");
        // Hashed build files: always from the copy when there (content-addressed, never stale), so
        // a page that started loading from the copy always finishes.
        const hashed = path.startsWith("/assets/");
        const page = !hashed && (wantsHtml || path.endsWith("/") || !extname(path));
        if (!hashed) {
          // A page: checked now, every time. Other files: at most once a second (a page loads many).
          if (page || now() - checkedAt > 1000) {
            checkedAt = now();
            fresh = snapshotIsCurrent(root, memo);
          }
          if (!fresh) return next();
        }
        const file = snapshotFile(dir, req.url, wantsHtml);
        if (!file) return next();
        let st;
        let body: Buffer;
        try {
          st = statSync(file);
          body = readFileSync(file);
        } catch {
          return next();
        }
        const isHtml = extname(file).toLowerCase() === ".html";
        if (isHtml) body = Buffer.from(withPlaceholderMarks(body.toString("utf8")));
        // Lets a reload ask "still the same?" and get 304 instead of the whole photo or font again.
        const etag = `W/"${st.size.toString(16)}-${Math.floor(st.mtimeMs).toString(16)}${isHtml ? "-m" : ""}"`;
        res.setHeader("ETag", etag);
        res.setHeader("Cache-Control", cacheControl(file));
        res.setHeader("X-Gojo-Preview", "build");
        if (req.headers["if-none-match"] === etag) {
          res.statusCode = 304;
          return res.end();
        }
        res.statusCode = 200;
        res.setHeader("Content-Type", TYPES[extname(file).toLowerCase()] ?? "application/octet-stream");
        res.setHeader("Content-Length", String(body.length));
        res.end(req.method === "HEAD" ? undefined : body);
      });
    },
  };
}
