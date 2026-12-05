import { spawn, spawnSync } from "node:child_process";
import { chmodSync, existsSync, readFileSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { inputFingerprint } from "../templates/site/scripts/preview-fingerprint.mjs";
import { cacheControl, PLACEHOLDER_MARKS, previewFromBuild, SNAPSHOT_DIR, SNAPSHOT_MARK, snapshotFile, snapshotIsCurrent, withPlaceholderMarks } from "../templates/site/scripts/preview-from-build";

let root = "";
const make = (rel: string, body = "x") => {
  const full = join(root, rel);
  mkdirSync(join(full, ".."), { recursive: true });
  writeFileSync(full, body);
};
/** A finished copy built from what the workspace holds now. */
const snap = () => {
  make(`${SNAPSHOT_DIR}/index.html`, "<html><body><h1>home</h1></body></html>");
  make(`${SNAPSHOT_DIR}/about/index.html`, "<h1>about</h1>");
  make(`${SNAPSHOT_DIR}/am/index.html`, "<h1>ቤት</h1>");
  make(`${SNAPSHOT_DIR}/assets/app-abc123.js`, "console.log(1)");
  make(`${SNAPSHOT_DIR}/fonts/f.woff2`, "font");
  make(`${SNAPSHOT_DIR}/${SNAPSHOT_MARK}`, inputFingerprint(root));
};
const fresh = () => {
  root = mkdtempSync(join(tmpdir(), "gojo-prev-"));
  make("src/site.json", '{"name":"Selam"}');
  make("public/images/a.webp", "img");
};

afterEach(() => {
  if (root) rmSync(root, { recursive: true, force: true });
  root = "";
});

describe("whether the finished copy is current", () => {
  it("ignores the same files written again (opening the builder), not a change", () => {
    fresh();
    snap();
    expect(snapshotIsCurrent(root)).toBe(true);
    // Rewritten with the same content and a new time: still current.
    make("src/site.json", '{"name":"Selam"}');
    utimesSync(join(root, "src/site.json"), new Date(), new Date(Date.now() + 5000));
    expect(snapshotIsCurrent(root)).toBe(true);
    // A real change: stale, even when written in the same second.
    make("src/site.json", '{"name":"Selam Salon"}');
    expect(snapshotIsCurrent(root)).toBe(false);
  });

  it("sees a new or removed file", () => {
    fresh();
    snap();
    make("public/images/b.webp", "img2");
    expect(snapshotIsCurrent(root)).toBe(false);
    rmSync(join(root, "public/images/b.webp"));
    expect(snapshotIsCurrent(root)).toBe(true);
  });

  it("is never current without a copy", () => {
    fresh();
    expect(snapshotIsCurrent(root)).toBe(false);
  });
});

describe("addresses in the copy", () => {
  it("maps pages and files, inside the copy only", () => {
    fresh();
    snap();
    const dir = join(root, SNAPSHOT_DIR);
    expect(snapshotFile(dir, "/", true)).toBe(join(dir, "index.html"));
    expect(snapshotFile(dir, "/about", true)).toBe(join(dir, "about", "index.html"));
    expect(snapshotFile(dir, "/about/?x=1", true)).toBe(join(dir, "about", "index.html"));
    expect(snapshotFile(dir, "/assets/app-abc123.js", false)).toBe(join(dir, "assets", "app-abc123.js"));
    // An unknown page gets its language's home page; an unknown file is left to Vite.
    expect(snapshotFile(dir, "/menu", true)).toBe(join(dir, "index.html"));
    expect(snapshotFile(dir, "/am/old-page", true)).toBe(join(dir, "am", "index.html"));
    expect(snapshotFile(dir, "/missing.png", false)).toBeNull();
    expect(snapshotFile(dir, "/@vite/client", false)).toBeNull();
    expect(snapshotFile(dir, "/src/main.tsx", false)).toBeNull();
    expect(snapshotFile(dir, "/../package.json", false)).toBeNull();
    expect(snapshotFile(dir, "/%2e%2e/package.json", false)).toBeNull();
    expect(snapshotFile(dir, "/a%00b", false)).toBeNull();
  });

  it("never serves a link, wherever it points", () => {
    fresh();
    snap();
    const dir = join(root, SNAPSHOT_DIR);
    symlinkSync(join(root, "src/site.json"), join(dir, "leak.json"));
    expect(snapshotFile(dir, "/leak.json", false)).toBeNull();
  });

  it("caches hashed files for good, checks the rest, and marks placeholders in pages", () => {
    expect(cacheControl("/x/.gojo-preview/assets/app-1.js")).toContain("immutable");
    expect(cacheControl("/x/.gojo-preview/index.html")).toBe("no-cache");
    expect(withPlaceholderMarks("<body><p>x</p></body>")).toBe(`<body><p>x</p>${PLACEHOLDER_MARKS}</body>`);
  });
});

describe("the preview middleware", () => {
  let server: Server | null = null;
  const sent: unknown[] = [];
  afterEach(() => new Promise<void>((r) => (server ? server.close(() => r()) : r())));

  async function start() {
    const plugin = previewFromBuild({ root, watchMs: 60_000 });
    const uses: ((req: never, res: never, next: () => void) => void)[] = [];
    const hook = plugin.configureServer as (s: unknown) => void;
    hook({ config: { root }, middlewares: { use: (fn: never) => uses.push(fn) }, ws: { send: (m: unknown) => sent.push(m) } });
    server = createServer((req, res) => uses[0]!(req as never, res as never, () => res.writeHead(299).end("dev")));
    await new Promise<void>((r) => server!.listen(0, "127.0.0.1", r));
    const port = (server.address() as { port: number }).port;
    return (path: string, headers: Record<string, string> = { accept: "text/html" }) => fetch(`http://127.0.0.1:${port}${path}`, { headers });
  }

  it("serves the current copy, with placeholder marks on pages and 304 for a repeat", async () => {
    fresh();
    snap();
    const get = await start();
    const home = await get("/");
    expect(home.status).toBe(200);
    expect(home.headers.get("x-gojo-preview")).toBe("build");
    expect(await home.text()).toContain("placeholder-marks");
    const font = await get("/fonts/f.woff2", { accept: "*/*" });
    const etag = font.headers.get("etag")!;
    expect(etag).toBeTruthy();
    expect((await get("/fonts/f.woff2", { accept: "*/*", "if-none-match": etag })).status).toBe(304);
  });

  it("falls back to Vite for pages once the files changed, but still finishes a page's hashed files", async () => {
    fresh();
    snap();
    make("src/site.json", '{"name":"Changed"}');
    const get = await start();
    expect((await get("/")).status).toBe(299);
    const js = await get("/assets/app-abc123.js", { accept: "*/*" });
    expect(js.status).toBe(200);
    expect(js.headers.get("cache-control")).toContain("immutable");
  });

  it("falls back when there is no copy yet", async () => {
    fresh();
    const get = await start();
    expect((await get("/")).status).toBe(299);
  });
});

describe("the warm-up after a workspace starts", () => {
  const script = resolve("templates/site/scripts/preview-warm.mjs");
  /** Runs it with a stand-in npm that notes it was asked to build, and exits with `code`. */
  const warm = (code = 0) => {
    const bin = join(root, ".bin");
    make(".bin/npm", `#!/bin/sh\necho "$GOJO_WARM" > "$(dirname "$0")/../built-by-npm"\nexit ${code}\n`);
    chmodSync(join(bin, "npm"), 0o755);
    return spawnSync(process.execPath, [script], { cwd: root, env: { ...process.env, PATH: `${bin}:${process.env.PATH}` } }).status;
  };
  const built = () => existsSync(join(root, "built-by-npm")) && (rmSync(join(root, "built-by-npm")), true);

  it("builds nothing while the copy is current", () => {
    fresh();
    snap();
    expect(warm()).toBe(0);
    expect(built()).toBe(false);
  });

  it("builds, marked as a warm-up, when there is no copy or it is out of date", () => {
    fresh();
    expect(warm()).toBe(0);
    expect(readFileSync(join(root, "built-by-npm"), "utf8").trim()).toBe("1");
    expect(built()).toBe(true);
    snap();
    make("src/site.json", '{"name":"Changed"}');
    expect(warm()).toBe(0);
    expect(built()).toBe(true);
  });

  it("does not build the same failing files again, but does once they change", () => {
    fresh();
    expect(warm(1)).toBe(1);
    expect(built()).toBe(true);
    expect(warm(1)).toBe(0);
    expect(built()).toBe(false);
    make("src/site.json", '{"name":"Fixed"}');
    expect(warm()).toBe(0);
    expect(built()).toBe(true);
    expect(existsSync(join(root, ".gojo-preview-failed"))).toBe(false);
  });

  it("is no failure when it gave way to another build", () => {
    fresh();
    expect(warm(75)).toBe(0);
    expect(existsSync(join(root, ".gojo-preview-failed"))).toBe(false);
  });
});

describe("builds of a workspace take turns", () => {
  const script = resolve("templates/site/scripts/build-turn.mjs");
  const turn = (warm = false) => spawnSync(process.execPath, [script], { cwd: root, env: { ...process.env, GOJO_WARM: warm ? "1" : "" }, timeout: 20_000 });
  const mark = (pid: number, kind: string) => writeFileSync(join(root, ".gojo-build"), `${pid} ${kind}`);
  const holder = (warm = false) => spawn("sleep", ["30"], { detached: true, stdio: "ignore", env: { ...process.env, GOJO_WARM: warm ? "1" : "" } });
  const later = () => new Promise<number | null>((r) => spawn(process.execPath, [script], { cwd: root, stdio: "ignore" }).once("exit", r));
  const gone = (pid: number) => {
    try {
      process.kill(pid, 0);
      return false;
    } catch {
      return true;
    }
  };

  it("takes a turn left by a build that is gone", () => {
    fresh();
    mark(2_000_000_000, "build");
    expect(turn().status).toBe(0);
    expect(readFileSync(join(root, ".gojo-build"), "utf8")).toBe(`${process.pid} build`);
  });

  it("lets a warm-up give way to a running build", () => {
    fresh();
    const h = holder();
    try {
      mark(h.pid!, "build");
      expect(turn(true).status).toBe(75);
      expect(gone(h.pid!)).toBe(false);
    } finally {
      h.kill("SIGKILL");
    }
  });

  it("stops a running warm-up for a real build", async () => {
    fresh();
    const h = holder(true);
    const exited = new Promise((r) => h.once("exit", r));
    mark(h.pid!, "warm");
    expect(turn().status).toBe(0);
    await exited;
    expect(readFileSync(join(root, ".gojo-build"), "utf8")).toBe(`${process.pid} build`);
  });

  it("waits for a running real build", async () => {
    fresh();
    const h = holder();
    mark(h.pid!, "build");
    setTimeout(() => h.kill("SIGKILL"), 600);
    const started = Date.now();
    expect(await later()).toBe(0);
    expect(Date.now() - started).toBeGreaterThan(500);
  });

  it("never signals a process only because the mark calls it a warm-up", async () => {
    fresh();
    const h = holder(false);
    let killed = false;
    h.once("exit", () => (killed = true));
    mark(h.pid!, "warm");
    setTimeout(() => {
      expect(killed).toBe(false);
      h.kill("SIGKILL");
    }, 600);
    expect(await later()).toBe(0);
  });

  it("takes over a mark it cannot read", () => {
    fresh();
    mkdirSync(join(root, ".gojo-build"));
    expect(turn().status).toBe(0);
    expect(readFileSync(join(root, ".gojo-build"), "utf8")).toBe(`${process.pid} build`);
  });
});
