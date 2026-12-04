import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { cacheControl, newestSourceTime, previewFromBuild, SNAPSHOT_DIR, SNAPSHOT_MARK, snapshotFile, snapshotTime } from "../templates/site/scripts/preview-from-build";

let root = "";
const make = (rel: string, body = "x", time?: number) => {
  const full = join(root, rel);
  mkdirSync(join(full, ".."), { recursive: true });
  writeFileSync(full, body);
  if (time) utimesSync(full, time / 1000, time / 1000);
};
const snap = (t: number) => {
  make(`${SNAPSHOT_DIR}/index.html`, "<h1>home</h1>", t);
  make(`${SNAPSHOT_DIR}/about/index.html`, "<h1>about</h1>", t);
  make(`${SNAPSHOT_DIR}/assets/app-abc123.js`, "console.log(1)", t);
  make(`${SNAPSHOT_DIR}/${SNAPSHOT_MARK}`, "", t);
};

afterEach(() => {
  if (root) rmSync(root, { recursive: true, force: true });
});

describe("preview from the last build", () => {
  it("knows the copy's time and the newest source file", () => {
    root = mkdtempSync(join(tmpdir(), "gojo-prev-"));
    expect(snapshotTime(root)).toBeNull();
    make("src/site.json", "{}", 1_000_000);
    make("public/images/a.webp", "x", 2_000_000);
    snap(3_000_000);
    expect(snapshotTime(root)).toBe(3_000_000);
    expect(newestSourceTime(root)).toBe(2_000_000);
  });

  it("maps addresses to files inside the copy only", () => {
    root = mkdtempSync(join(tmpdir(), "gojo-prev-"));
    snap(1_000_000);
    const dir = join(root, SNAPSHOT_DIR);
    expect(snapshotFile(dir, "/", true)).toBe(join(dir, "index.html"));
    expect(snapshotFile(dir, "/about", true)).toBe(join(dir, "about", "index.html"));
    expect(snapshotFile(dir, "/about/?x=1", true)).toBe(join(dir, "about", "index.html"));
    expect(snapshotFile(dir, "/assets/app-abc123.js", false)).toBe(join(dir, "assets", "app-abc123.js"));
    // An unknown page gets the home page; an unknown file is left to the development server.
    expect(snapshotFile(dir, "/menu", true)).toBe(join(dir, "index.html"));
    expect(snapshotFile(dir, "/missing.png", false)).toBeNull();
    // Vite's own paths and attempts to leave the copy.
    expect(snapshotFile(dir, "/@vite/client", false)).toBeNull();
    expect(snapshotFile(dir, "/src/main.tsx", false)).toBeNull();
    expect(snapshotFile(dir, "/../package.json", false)).toBeNull();
    expect(snapshotFile(dir, "/%2e%2e/package.json", false)).toBeNull();
    expect(snapshotFile(dir, "/a%00b", false)).toBeNull();
  });

  it("caches hashed build files for good and checks pages each time", () => {
    expect(cacheControl("/x/.gojo-preview/assets/app-1.js")).toContain("immutable");
    expect(cacheControl("/x/.gojo-preview/index.html")).toBe("no-cache");
  });
});

describe("the preview middleware", () => {
  let server: Server | null = null;
  afterEach(() => new Promise<void>((r) => (server ? server.close(() => r()) : r())));

  async function start(now: () => number) {
    const plugin = previewFromBuild({ root, now });
    const uses: ((req: never, res: never, next: () => void) => void)[] = [];
    const hook = plugin.configureServer as (s: unknown) => void;
    hook({ config: { root }, middlewares: { use: (fn: never) => uses.push(fn) } });
    server = createServer((req, res) => uses[0]!(req as never, res as never, () => res.writeHead(299).end("dev")));
    await new Promise<void>((r) => server!.listen(0, "127.0.0.1", r));
    const port = (server.address() as { port: number }).port;
    return (path: string, accept = "text/html") => fetch(`http://127.0.0.1:${port}${path}`, { headers: { accept } });
  }

  it("serves the finished copy while it is current", async () => {
    root = mkdtempSync(join(tmpdir(), "gojo-prev-"));
    make("src/site.json", "{}", 1_000_000);
    snap(2_000_000);
    const get = await start(() => 10_000_000);
    const home = await get("/");
    expect(home.status).toBe(200);
    expect(home.headers.get("x-gojo-preview")).toBe("build");
    expect(home.headers.get("content-type")).toContain("text/html");
    expect(await home.text()).toBe("<h1>home</h1>");
    const js = await get("/assets/app-abc123.js", "*/*");
    expect(js.headers.get("content-type")).toContain("javascript");
    expect(js.headers.get("cache-control")).toContain("immutable");
  });

  it("falls back to the development server once a source file is newer (a restore, a new look)", async () => {
    root = mkdtempSync(join(tmpdir(), "gojo-prev-"));
    snap(2_000_000);
    make("src/site.json", "{}", 3_000_000);
    const get = await start(() => 10_000_000);
    const res = await get("/");
    expect(res.status).toBe(299);
    expect(await res.text()).toBe("dev");
  });

  it("falls back when there is no finished copy yet", async () => {
    root = mkdtempSync(join(tmpdir(), "gojo-prev-"));
    make("src/site.json", "{}", 1_000_000);
    const get = await start(() => 10_000_000);
    expect((await get("/")).status).toBe(299);
  });
});
