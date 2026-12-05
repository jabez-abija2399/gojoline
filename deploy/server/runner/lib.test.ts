import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { containerName, execArgs, packArgs, packSizeArgs, pipeCapped, previewHostName, runArgs, safeSitePath, signPreview, siteHostSlug, tarFiles, toStop, TtlCache, untar, verifyPreview } from "./lib.ts";

const ID = "0f8fad5b-d9cb-469f-a165-70867728950e";

describe("sandbox runner helpers", () => {
  it("names only project UUIDs", () => {
    expect(containerName(ID)).toBe(`gojo-${ID}`);
    expect(containerName(ID.toUpperCase())).toBe(`gojo-${ID}`);
    for (const bad of ["", "app", "../x", `${ID};rm`, "gojo-app", "x".repeat(36)]) expect(containerName(bad)).toBeNull();
  });

  it("accepts only plain relative paths inside the site", () => {
    expect(safeSitePath("src/site.json")).toBe("src/site.json");
    expect(safeSitePath("./public/images/a-1.webp")).toBe("public/images/a-1.webp");
    for (const bad of ["/etc/passwd", "../x", "src/../../x", "src//a", "a\0b", "src/$(id)", "", 5, "a b"]) expect(safeSitePath(bad)).toBeNull();
  });

  it("starts workspaces with fixed hardening flags and nothing from the caller", () => {
    const args = runArgs(`gojo-${ID}`, "gojoline-sandbox", "gojoline-previews", { memory: "768m", cpus: "1", pids: 512 });
    for (const f of ["--rm", "--cap-drop", "no-new-privileges", "--pids-limit", "--memory-swap"]) expect(args).toContain(f);
    expect(args.slice(args.indexOf("--user"), args.indexOf("--user") + 2)).toEqual(["--user", "node"]);
    expect(args).not.toContain("--privileged");
    expect(args.some((a) => a.includes("docker.sock") || a === "-v" || a === "--volume")).toBe(false);
    expect(args.at(-1)).toBe("gojoline-sandbox");
  });

  it("runs only allowed commands, as node, with a timeout and VITE_ variables only", () => {
    expect(execArgs("gojo-x", ["npm", "run", "build"], { timeoutS: 300, env: { VITE_DATA_API: "https://a" } })).toEqual(["exec", "-u", "node", "-w", "/site", "-e", "VITE_DATA_API=https://a", "gojo-x", "timeout", "-k", "5", "300", "npm", "run", "build"]);
    expect(execArgs("gojo-x", ["node", "scripts/preview-warm.mjs"], { timeoutS: 300 })).not.toBeNull();
    expect(execArgs("gojo-x", ["sh", "-c", "id"], { timeoutS: 5 })).toBeNull();
    expect(execArgs("gojo-x", ["bash"], { timeoutS: 5 })).toBeNull();
    expect(execArgs("gojo-x", ["npm"], { timeoutS: 5, env: { PATH: "/tmp" } })).toBeNull();
    expect(execArgs("gojo-x", ["npm"], { timeoutS: 5, cwd: "../" })).toBeNull();
    expect(execArgs("gojo-x", [], { timeoutS: 5 })).toBeNull();
  });

  it("writes a tar that GNU tar extracts byte for byte, with nested folders", () => {
    const dir = mkdtempSync(join(tmpdir(), "tar-"));
    const long = `src/${"deep/".repeat(22)}file.ts`;
    const bin = Buffer.from([0, 1, 2, 255, 254]);
    writeFileSync(join(dir, "a.tar"), tarFiles([{ path: "src/site.json", data: Buffer.from('{"a":1}') }, { path: "public/images/x.webp", data: bin }, { path: long, data: Buffer.from("ok") }]));
    execFileSync("tar", ["-x", "-f", "a.tar"], { cwd: dir });
    expect(readFileSync(join(dir, "src/site.json"), "utf8")).toBe('{"a":1}');
    expect(readFileSync(join(dir, "public/images/x.webp"))).toEqual(bin);
    expect(readFileSync(join(dir, long), "utf8")).toBe("ok");
  });

  it("reads back what GNU tar packs (ustar): files byte for byte, long paths, no folders or links", () => {
    const dir = mkdtempSync(join(tmpdir(), "untar-"));
    const long = `dist/${"page/".repeat(22)}index.html`;
    const bin = Buffer.from([0, 1, 2, 255, 254, 0]);
    mkdirSync(join(dir, long, ".."), { recursive: true });
    mkdirSync(join(dir, "dist/assets"), { recursive: true });
    writeFileSync(join(dir, long), "deep");
    writeFileSync(join(dir, "dist/index.html"), "<!doctype html>");
    writeFileSync(join(dir, "dist/assets/x.webp"), bin);
    writeFileSync(join(dir, "dist/empty.txt"), "");
    symlinkSync("/etc/passwd", join(dir, "dist/link"));
    const archive = execFileSync("tar", ["-c", "--format=ustar", "-f", "-", "dist"], { cwd: dir });
    const files = new Map(untar(archive).map((f) => [f.path, f.data]));
    expect([...files.keys()].sort()).toEqual(["dist/assets/x.webp", "dist/empty.txt", "dist/index.html", long].sort());
    expect(files.get("dist/assets/x.webp")).toEqual(bin);
    expect(files.get(long)?.toString()).toBe("deep");
    expect(files.get("dist/empty.txt")?.length).toBe(0);
    // Round trip with the runner's own writer.
    expect(untar(tarFiles([{ path: "a/b.txt", data: Buffer.from("hi") }]))).toEqual([{ path: "a/b.txt", data: Buffer.from("hi") }]);
  });

  it("refuses a damaged or cut-off archive instead of returning part of it", () => {
    const archive = tarFiles([{ path: "dist/a.html", data: Buffer.alloc(2000, 97) }, { path: "dist/b.html", data: Buffer.from("b") }]);
    expect(() => untar(archive.subarray(0, 1500))).toThrow(/tar/);
    const bad = Buffer.from(archive);
    bad[0] = 66;
    expect(() => untar(bad)).toThrow(/tar/);
    expect(() => untar(archive.subarray(0, archive.length - 1024))).toThrow(/truncated/);
  });

  it("refuses an archive that names the same file twice", () => {
    const twice = tarFiles([{ path: "dist/a.js", data: Buffer.from("one") }, { path: "dist/a.js", data: Buffer.from("two") }]);
    expect(() => untar(twice)).toThrow(/repeated/);
  });

  it("streams a pack through, waiting for a slow reader, and cuts it off past the cap", async () => {
    const { PassThrough, Writable } = await import("node:stream");
    const got: Buffer[] = [];
    let slow = true;
    const sink = new Writable({
      highWaterMark: 4,
      write(chunk: Buffer, _enc, done) {
        got.push(chunk);
        if (slow) setTimeout(done, 5);
        else done();
      },
    });
    const source = new PassThrough();
    const piping = pipeCapped(source, sink, 100, () => undefined);
    for (let i = 0; i < 10; i++) source.write(Buffer.alloc(10, i));
    source.end();
    expect(await piping).toBe("done");
    await new Promise((r) => sink.end(r));
    expect(Buffer.concat(got).length).toBe(100);

    slow = false;
    const over = new PassThrough();
    let cut = 0;
    const kept: Buffer[] = [];
    const result = pipeCapped(over, { write: (c) => (kept.push(c), true), once: () => undefined }, 25, () => cut++);
    for (let i = 0; i < 5; i++) over.write(Buffer.alloc(10, i));
    expect(await result).toBe("over");
    expect(cut).toBe(1);
    expect(Buffer.concat(kept).length).toBe(20);
  });

  it("measures a packable folder only", () => {
    expect(packSizeArgs("gojo-x", "dist")).toEqual(["exec", "-u", "node", "-w", "/site", "gojo-x", "du", "-sb", "--", "dist"]);
    expect(packSizeArgs("gojo-x", "src")).toBeNull();
  });

  it("packs only the build output folder", () => {
    expect(packArgs("gojo-x", "dist")).toEqual(["exec", "-u", "node", "-w", "/site", "gojo-x", "tar", "-c", "--format=ustar", "-f", "-", "--", "dist"]);
    for (const bad of ["src", "/", "..", "dist/..", "", 5, null]) expect(packArgs("gojo-x", bad)).toBeNull();
  });

  it("stops idle workspaces and the least recently used beyond the limit, never the one being opened", () => {
    const now = 1_000_000;
    const used = new Map([["a", now - 20 * 60_000], ["b", now - 1000], ["c", now - 2000], ["d", now - 3000], ["e", now]]);
    expect(toStop(used, now, 15 * 60_000, 3, "e").sort()).toEqual(["a", "d"]);
    expect(toStop(used, now, 15 * 60_000, 1, "d").sort()).toEqual(["a", "b", "c", "e"]);
  });

  it("lets Caddy certify only workspace preview hosts", () => {
    expect(previewHostName(`gojo-${ID}.preview.afridea.et`, "afridea.et")).toBe(`gojo-${ID}`);
    for (const bad of ["gojoline.afridea.et", `app.preview.afridea.et`, `gojo-${ID}.preview.evil.et`, `x.gojo-${ID}.preview.afridea.et`]) expect(previewHostName(bad, "afridea.et")).toBeNull();
  });

  it("lets Caddy certify only live customer sites' own addresses", () => {
    expect(siteHostSlug("bole-cafe.afridea.et", "afridea.et", "gojoline.afridea.et")).toBe("bole-cafe");
    for (const bad of [
      "gojoline.afridea.et", // the app itself
      "afridea.et",
      "a.b.afridea.et", // deeper names (previews have their own rule)
      "evil.com",
      "bole-cafe.afridea.et.evil.com",
      "xafridea.et",
      "-bad.afridea.et",
      "ab.afridea.et",
      "a--b.afridea.et",
      "../x.afridea.et",
      `${"a".repeat(41)}.afridea.et`,
    ])
      expect(siteHostSlug(bad, "afridea.et", "gojoline.afridea.et")).toBeNull();
    expect(siteHostSlug("bole-cafe.afridea.et", "", "")).toBeNull();
  });

  it("answers the live check from memory for a while", async () => {
    const cache = new TtlCache(30_000, 2);
    let loads = 0;
    const load = async () => (++loads, true);
    expect(await cache.get("a", 0, load)).toBe(true);
    expect(await cache.get("a", 29_000, load)).toBe(true);
    expect(loads).toBe(1);
    await cache.get("a", 31_000, load);
    expect(loads).toBe(2);
    await cache.get("b", 31_000, load);
    await cache.get("c", 31_000, load);
    await cache.get("a", 31_001, load);
    expect(loads).toBe(5); // bounded: the oldest entry went
  });

  it("never stops a workspace in the middle of a command, even past the limit", () => {
    const now = 1_000_000;
    const used = new Map([["a", now - 5000], ["b", now - 4000], ["c", now]]);
    expect(toStop(used, now, 15 * 60_000, 1, "c", new Set(["a", "b"]))).toEqual([]);
    expect(toStop(new Map([["a", now - 20 * 60_000]]), now, 15 * 60_000, 2, undefined, new Set(["a"]))).toEqual([]);
  });

  it("signs preview passes for one workspace, until they expire", () => {
    const s = "x".repeat(32);
    const t = signPreview(s, "gojo-a", 2000);
    expect(verifyPreview(s, "gojo-a", t, 1000)).toBe(true);
    expect(verifyPreview(s, "gojo-b", t, 1000)).toBe(false);
    expect(verifyPreview(s, "gojo-a", t, 2001)).toBe(false);
    expect(verifyPreview("y".repeat(32), "gojo-a", t, 1000)).toBe(false);
    expect(verifyPreview(s, "gojo-a", `9999999999.${t.split(".")[1]}`, 1000)).toBe(false);
    for (const bad of [null, "", "abc", "1.", ".x", "x".repeat(300)]) expect(verifyPreview(s, "gojo-a", bad, 1000)).toBe(false);
  });

  it("passes a publish's real-sized settings (SEO and business info JSON), within a total cap", () => {
    const seo = JSON.stringify({ title: "Hana Beauty Salon", description: "x".repeat(5000), image: "/images/hero.webp" });
    expect(execArgs("gojo-x", ["npm", "run", "build"], { timeoutS: 300, env: { VITE_SEO: seo, VITE_LIVE: "y".repeat(8000) } })).not.toBeNull();
    expect(execArgs("gojo-x", ["npm"], { timeoutS: 5, env: { VITE_A: "a".repeat(32_001) } })).toBeNull();
    expect(execArgs("gojo-x", ["npm"], { timeoutS: 5, env: { VITE_A: "a".repeat(32_000), VITE_B: "b".repeat(32_000) } })).toBeNull();
  });
});
