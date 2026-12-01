import { gzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { MAX_PACK_BYTES, tarFiles } from "@/deploy/server/runner/lib";
import { MAX_FILE_BYTES } from "@/lib/publish/scan";
import { VercelSiteSandbox } from "./vercel";

type Cmd = { cmd: string; args?: string[] };
const out = (exitCode: number, stdout = "") => ({ exitCode, stdout: async () => stdout, stderr: async () => "" });

/** A pretend Vercel sandbox: the build passes; `tar` makes `archive`; `stat` reports `archiveSize`. */
function fakeSandbox(opts: { archive?: Buffer | null; archiveSize?: number; dist?: Record<string, number> }) {
  const reads: string[] = [];
  const dist = opts.dist ?? { "dist/index.html": 10 };
  const sandbox = {
    name: "gojo-x",
    async writeFiles() {},
    async runCommand(c: Cmd) {
      if (c.cmd === "npm") return out(0, "built");
      if (c.cmd === "tar") return out(opts.archive === null ? 2 : 0);
      if (c.cmd === "stat") return out(0, String(opts.archiveSize ?? opts.archive?.length ?? 0));
      if (c.cmd === "find" && c.args?.includes("-printf")) return out(0, Object.entries(dist).map(([p, n]) => `${n} ${p}`).join("\n"));
      if (c.cmd === "find") return out(0, "");
      return out(0);
    },
    async readFileToBuffer(f: { path: string }) {
      if (!f.path.startsWith("src/")) reads.push(f.path);
      if (f.path.startsWith("/tmp/gojo-dist-")) return opts.archive ?? null;
      const n = dist[f.path];
      return n === undefined ? null : Buffer.alloc(n, 97);
    },
  };
  return { site: new VercelSiteSandbox(sandbox as never), reads };
}

describe("VercelSiteSandbox reading a build back", () => {
  it("takes the built site from one archive", async () => {
    const archive = gzipSync(tarFiles([{ path: "dist/index.html", data: Buffer.from("<h1>hi</h1>") }]));
    const { site, reads } = fakeSandbox({ archive });
    const built = await site.buildForPublish({});
    expect(built.files).toEqual([{ path: "index.html", data: Buffer.from("<h1>hi</h1>") }]);
    expect(reads).toHaveLength(1);
  });

  it("refuses an archive over the cap before downloading it (no fallback)", async () => {
    const { site, reads } = fakeSandbox({ archive: Buffer.alloc(10), archiveSize: MAX_PACK_BYTES + 1 });
    await expect(site.buildForPublish({})).rejects.toThrow("site_too_large");
    expect(reads).toEqual([]);
  });

  it("falls back to file by file when the archive repeats a name, and refuses files over the cap there", async () => {
    const twice = gzipSync(tarFiles([{ path: "dist/a.js", data: Buffer.from("1") }, { path: "dist/a.js", data: Buffer.from("2") }]));
    const ok = fakeSandbox({ archive: twice, dist: { "dist/index.html": 5 } });
    expect((await ok.site.buildForPublish({})).files.map((f) => f.path)).toEqual(["index.html"]);
    const big = fakeSandbox({ archive: null, dist: { "dist/index.html": 5, "dist/huge.js": MAX_FILE_BYTES + 1 } });
    await expect(big.site.buildForPublish({})).rejects.toThrow("site_too_large");
    expect(big.reads.some((p) => p.includes("huge"))).toBe(false);
  });
});
