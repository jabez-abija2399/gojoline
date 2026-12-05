import { describe, expect, it } from "vitest";
import { tarFiles, verifyPreview } from "@/deploy/server/runner/lib";
import { DockerSandboxProvider, isBuilding, oneBuildAtATime, WARM_TIMEOUT_S } from "./docker";

const ID = "0f8fad5b-d9cb-469f-a165-70867728950e";

/** A pretend runner: a file system per project, `npm run build` writes dist/, the dev server is up after one ping. */
function fakeRunner(opts: { host?: string; buildOk?: boolean; pack?: "ok" | "damaged" | "too_large"; built?: number; fresh?: boolean } = {}) {
  const files = new Map<string, Buffer>();
  const calls: { path: string; body: Record<string, unknown> }[] = [];
  let pings = 0;
  const reply = (v: unknown) => new Response(JSON.stringify(v), { status: 200 });
  const fetchFn = (async (url: string, init?: RequestInit) => {
    const path = new URL(url).pathname;
    const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
    expect((init?.headers as Record<string, string>).Authorization).toBe("Bearer s3cret-s3cret-s3cret-s3cret");
    calls.push({ path, body });
    if (path === "/open") return reply({ name: `gojo-${body.project as string}`, fresh: opts.fresh ?? true, previewHost: opts.host ?? `gojo-${body.project as string}.preview.afridea.et` });
    if (path === "/write") {
      for (const f of body.files as { path: string; data: string }[]) files.set(f.path, Buffer.from(f.data, "base64"));
      return reply({ ok: true });
    }
    if (path === "/pack" && opts.pack === "too_large") return new Response('{"error":"too_large"}', { status: 413 });
    if (path === "/pack" && opts.pack) {
      expect(body).toEqual({ project: ID, dir: "dist" });
      const archive = tarFiles([...files].filter(([p]) => p.startsWith("dist/")).map(([p, data]) => ({ path: p, data })));
      return new Response(new Uint8Array(opts.pack === "ok" ? archive : archive.subarray(0, 700)), { status: 200 });
    }
    if (path === "/read") {
      const f = files.get(String(body.path));
      return reply({ data: f ? f.toString("base64") : null });
    }
    if (path === "/exec") {
      const cmd = body.cmd as string[];
      if (cmd[0] === "node") return reply({ exitCode: pings++ > 0 ? 0 : 1, stdout: "", stderr: "" });
      if (cmd[0] === "find" && cmd.includes("-printf")) return reply({ exitCode: 0, stdout: [...files].filter(([p]) => p.startsWith("dist/")).map(([p, d]) => `${d.length} ${p}`).join("\n"), stderr: "" });
      if (cmd[0] === "find") return reply({ exitCode: 0, stdout: [...files.keys()].filter((p) => cmd.slice(1, -2).some((d) => p.startsWith(`${d}/`))).join("\n"), stderr: "" });
      if (cmd[0] === "rm") {
        for (const p of cmd.slice(3)) files.delete(p);
        return reply({ exitCode: 0, stdout: "", stderr: "" });
      }
      if (cmd[0] === "npm") {
        if (opts.buildOk === false) return reply({ exitCode: 1, stdout: "", stderr: "site.json: hero.title is required" });
        files.set("dist/index.html", Buffer.from("<html>built</html>"));
        files.set("dist/images/a.webp", Buffer.from([0, 255, 1]));
        for (let i = 0; i < (opts.built ?? 0); i++) files.set(`dist/p${i}.html`, Buffer.from("p"));
        return reply({ exitCode: 0, stdout: "built", stderr: "" });
      }
    }
    return new Response("{}", { status: 404 });
  }) as typeof fetch;
  return { fetchFn, files, calls };
}

describe("DockerSandboxProvider (through the runner)", () => {
  const config = (fetchFn: typeof fetch) => ({ url: "http://runner:7070/", secret: "s3cret-s3cret-s3cret-s3cret", fetch: fetchFn });

  it("opens, restores the saved version, waits for the preview and gives its own HTTPS origin", async () => {
    const r = fakeRunner();
    r.files.set("src/old.json", Buffer.from("{}"));
    const site = await new DockerSandboxProvider(config(r.fetchFn)).open(ID, { "src/site.json": '{"name":"Selam"}' });
    expect(site.previewUrl).toMatch(new RegExp(`^https://gojo-${ID}\\.preview\\.afridea\\.et/\\?gojo_preview=\\d+\\.[\\w-]+$`));
    const pass = decodeURIComponent(site.previewUrl.split("=")[1]!);
    expect(verifyPreview("s3cret-s3cret-s3cret-s3cret", `gojo-${ID}`, pass, Math.floor(Date.now() / 1000))).toBe(true);
    expect(verifyPreview("s3cret-s3cret-s3cret-s3cret", "gojo-00000000-0000-0000-0000-000000000000", pass, Math.floor(Date.now() / 1000))).toBe(false);
    expect(await site.readFile("src/site.json")).toBe('{"name":"Selam"}');
    expect(r.calls[0]).toEqual({ path: "/open", body: { project: ID } });
    expect(r.calls.filter((c) => c.path === "/exec" && (c.body.cmd as string[])[0] === "node").length).toBe(2);
  });

  it("refuses a preview host that isn't a workspace's own", async () => {
    const r = fakeRunner({ host: "gojoline.afridea.et" });
    await expect(new DockerSandboxProvider(config(r.fetchFn)).open(ID, null)).rejects.toThrow("Unexpected preview host");
  });

  it("puts locked template files back before building, and returns the build's files for publishing", async () => {
    const r = fakeRunner();
    const site = await new DockerSandboxProvider(config(r.fetchFn)).open(ID, null);
    const built = await site.buildForPublish({ VITE_DATA_API: "https://gojoline.afridea.et" });
    expect(built.ok).toBe(true);
    expect(built.files).toEqual([{ path: "index.html", data: Buffer.from("<html>built</html>") }, { path: "images/a.webp", data: Buffer.from([0, 255, 1]) }]);
    const npm = r.calls.find((c) => c.path === "/exec" && (c.body.cmd as string[])[0] === "npm")!;
    expect(npm.body.env).toEqual({ VITE_DATA_API: "https://gojoline.afridea.et" });
    const lockedWrite = r.calls.findIndex((c) => c.path === "/write");
    expect(lockedWrite).toBeGreaterThanOrEqual(0);
    expect(lockedWrite).toBeLessThan(r.calls.indexOf(npm));
    expect(r.files.has("package.json")).toBe(true);
  });

  it("reads the built site back in one archive when the runner can pack it", async () => {
    const r = fakeRunner({ pack: "ok" });
    const site = await new DockerSandboxProvider(config(r.fetchFn)).open(ID, null);
    const built = await site.buildForPublish({});
    expect(built.files).toEqual([{ path: "index.html", data: Buffer.from("<html>built</html>") }, { path: "images/a.webp", data: Buffer.from([0, 255, 1]) }]);
    expect(r.calls.filter((c) => c.path === "/pack")).toHaveLength(1);
    expect(r.calls.some((c) => c.path === "/read" && String(c.body.path).startsWith("dist/"))).toBe(false);
  });

  it("a site too big to pack is final (no slow fallback that fails anyway)", async () => {
    const r = fakeRunner({ pack: "too_large" });
    const site = await new DockerSandboxProvider(config(r.fetchFn)).open(ID, null);
    await expect(site.buildForPublish({})).rejects.toThrow("site_too_large");
    expect(r.calls.some((c) => c.path === "/read" && String(c.body.path).startsWith("dist/"))).toBe(false);
  });

  it("fails a build with more files than a site may publish, from the archive or the fallback", async () => {
    for (const pack of ["ok", undefined] as const) {
      const r = fakeRunner({ pack, built: 500 });
      const site = await new DockerSandboxProvider(config(r.fetchFn)).open(ID, null);
      const built = await site.buildForPublish({});
      expect(built).toMatchObject({ ok: false, files: [] });
      expect(built.output).toContain("502 files; at most 500");
      expect(r.calls.some((c) => c.path === "/read" && String(c.body.path).startsWith("dist/"))).toBe(false);
    }
  });

  it("never publishes part of a damaged archive: it reads the files one by one instead", async () => {
    const r = fakeRunner({ pack: "damaged" });
    const site = await new DockerSandboxProvider(config(r.fetchFn)).open(ID, null);
    const built = await site.buildForPublish({});
    expect(built.files.map((f) => f.path)).toEqual(["index.html", "images/a.webp"]);
    expect(r.calls.filter((c) => c.path === "/read" && String(c.body.path).startsWith("dist/"))).toHaveLength(2);
  });

  it("reports a failed check build with its errors for the agent", async () => {
    const r = fakeRunner({ buildOk: false });
    const site = await new DockerSandboxProvider(config(r.fetchFn)).open(ID, null);
    const res = await site.runBuild();
    expect(res.ok).toBe(false);
    expect(res.output).toContain("hero.title is required");
  });

  it("writes only owner photos as assets", async () => {
    const r = fakeRunner();
    const site = await new DockerSandboxProvider(config(r.fetchFn)).open(ID, null);
    await site.writeAssets([{ path: "public/images/a.webp", data: Buffer.from([1]) }, { path: "src/evil.ts", data: Buffer.from("x") }]);
    expect(r.files.has("public/images/a.webp")).toBe(true);
    expect(r.files.has("src/evil.ts")).toBe(false);
  });

  it("warms a just-started preview once, writing nothing first, and never while a build of the site runs", async () => {
    const warm = (c: { path: string; body: Record<string, unknown> }) => c.path === "/exec" && (c.body.cmd as string[]).join(" ") === "node scripts/preview-warm.mjs";
    const r = fakeRunner();
    const busy = await new DockerSandboxProvider(config(r.fetchFn)).open(ID, null);
    let finish = () => {};
    const other = oneBuildAtATime(ID, () => new Promise<void>((res) => (finish = res)));
    await busy.warmPreview!();
    expect(r.calls.filter(warm)).toHaveLength(0);
    finish();
    await other;

    const site = await new DockerSandboxProvider(config(r.fetchFn)).open(ID, null);
    const before = r.calls.length;
    await site.warmPreview!();
    await site.warmPreview!();
    expect(r.calls.slice(before).map((c) => c.path)).toEqual(["/exec"]);
    expect(r.calls.filter(warm)[0]!.body.timeoutS).toBe(WARM_TIMEOUT_S);
  });

  it("warms one site at a time on the server, and not a workspace that was already running", async () => {
    const warm = (c: { path: string; body: Record<string, unknown> }) => c.path === "/exec" && (c.body.cmd as string[]).join(" ") === "node scripts/preview-warm.mjs";
    let release = () => {};
    const r = fakeRunner();
    const slow = (async (url: string, init?: RequestInit) => {
      if (String(init?.body).includes("preview-warm")) await new Promise<void>((res) => (release = res));
      return r.fetchFn(url, init);
    }) as typeof fetch;
    const a = await new DockerSandboxProvider(config(slow)).open(ID, null);
    const b = await new DockerSandboxProvider(config(slow)).open("1f8fad5b-d9cb-469f-a165-70867728950e", null);
    const first = a.warmPreview!();
    await new Promise((res) => setTimeout(res, 10));
    await b.warmPreview!();
    release();
    await first;
    expect(r.calls.filter(warm)).toHaveLength(1);

    const stale = fakeRunner({ fresh: false });
    const running = await new DockerSandboxProvider(config(stale.fetchFn)).open(ID, null);
    await running.warmPreview!();
    expect(stale.calls.filter(warm)).toHaveLength(0);
  });
});

describe("one build at a time per site", () => {
  it("runs a site's builds one after another, other sites' at once, and goes on after a failure", async () => {
    const order: string[] = [];
    let finishA = () => {};
    const a = oneBuildAtATime("p1", () => new Promise<void>((res) => (finishA = () => { order.push("a"); res(); })));
    const b = oneBuildAtATime("p1", async () => { order.push("b"); });
    const c = oneBuildAtATime("p2", async () => { order.push("c"); });
    await c;
    expect(order).toEqual(["c"]);
    expect(isBuilding("p1")).toBe(true);
    finishA();
    await Promise.all([a, b]);
    expect(order).toEqual(["c", "a", "b"]);
    await expect(oneBuildAtATime("p1", async () => { throw new Error("build broke"); })).rejects.toThrow("build broke");
    expect(await oneBuildAtATime("p1", async () => 7)).toBe(7);
    expect(isBuilding("p1")).toBe(false);
  });
});
