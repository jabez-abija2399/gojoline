import "server-only";
import { randomBytes } from "node:crypto";
import { gunzipSync } from "node:zlib";
import { Sandbox } from "@vercel/sandbox";
import { MAX_PACK_BYTES, untar } from "@/deploy/server/runner/lib";
import { BUILD_TIMEOUT_MS, type BuildResult } from "@/lib/agent/workspace";
import type { PublishFile } from "@/lib/providers/publish/types";
import { MAX_FILE_BYTES } from "@/lib/publish/scan";
import { distFromArchive, mapLimit, MAX_BUILT_FILES } from "./dist";
import { isVersionedPath, lockedTemplateFiles, stockFilesFor, templateFiles } from "@/lib/template/files";
import type { SandboxProvider, SiteSandbox } from "./types";

const PORT = 5173;
const ROOT = "/vercel/sandbox/site";
// Short idle life: the Hobby plan allows 10 sandboxes at once.
const IDLE_TIMEOUT_MS = 15 * 60_000;

export interface VercelSandboxConfig {
  teamId: string;
  projectId: string;
  token: string;
  /** Snapshot with the template and node_modules installed (scripts/sandbox-snapshot.mts). */
  snapshotId?: string;
}

/**
 * Vercel Sandbox (Firecracker microVM per project). AI-written code runs only here.
 * After setup the sandbox gets no outbound network access, so generated code can't
 * reach anything; the preview is served on its own *.vercel.run origin.
 */
export class VercelSandboxProvider implements SandboxProvider {
  constructor(private config: VercelSandboxConfig) {}

  async open(projectId: string, files: Record<string, string> | null): Promise<SiteSandbox> {
    if (!/^[a-zA-Z0-9_-]{1,64}$/.test(projectId)) throw new Error("Invalid project id");
    const creds = { teamId: this.config.teamId, projectId: this.config.projectId, token: this.config.token };
    const name = `gojo-${projectId}`.toLowerCase();

    let sandbox: Sandbox;
    let fresh = false;
    try {
      sandbox = await Sandbox.get({ ...creds, name });
      // A sandbox that stopped comes back from its base image, not from where it left off.
      if (sandbox.status !== "running") fresh = true;
    } catch {
      fresh = true;
      sandbox = await Sandbox.create({
        ...creds,
        name,
        ports: [PORT],
        timeout: IDLE_TIMEOUT_MS,
        resources: { vcpus: 2 },
        // With a snapshot nothing needs the network, so it is closed from the start.
        ...(this.config.snapshotId
          ? { source: { type: "snapshot" as const, snapshotId: this.config.snapshotId }, networkPolicy: "deny-all" as const }
          : { runtime: "node22" }),
        tags: { app: "gojoline", project: projectId.slice(0, 60) },
        // Not persistent: project files are restored from Gojoline's own versions, and a saved
        // filesystem per idle sandbox (~340 MB each) would fill the plan's snapshot storage.
        persistent: false,
        snapshotExpiration: 86_400_000,
      });
    }

    const site = new VercelSiteSandbox(sandbox);
    try {
      if (fresh && !this.config.snapshotId) await site.installTemplate();
      // The snapshot provides node_modules; template files always come from this deployment.
      else if (fresh) await site.syncTemplate();
      if (files) await site.restoreFiles(files);
    } finally {
      await sandbox.updateNetworkPolicy("deny-all");
    }
    await site.ensureDevServer();
    return site;
  }
}

export class VercelSiteSandbox implements SiteSandbox {
  private stockSent = new Set<string>();
  constructor(private sandbox: Sandbox) {}

  get id() {
    return this.sandbox.name;
  }

  get previewUrl() {
    const url = this.sandbox.domain(PORT);
    if (!/^https:\/\/[a-z0-9-]+\.vercel\.run$/.test(url)) throw new Error("Unexpected preview URL");
    return url;
  }

  /** Slow path when no snapshot exists: copy the template and install dependencies. */
  async installTemplate() {
    await this.sandbox.mkDir(ROOT).catch(() => undefined);
    await this.sandbox.writeFiles(
      templateFiles().map((f) => ({ path: `${ROOT}/${f.path}`, content: typeof f.content === "string" ? f.content : new Uint8Array(f.content) })),
    );
    const install = await this.sandbox.runCommand({ cmd: "npm", args: ["ci", "--no-audit", "--no-fund"], cwd: ROOT });
    if (install.exitCode !== 0) throw new Error(`Template install failed: ${(await install.stderr()).slice(-500)}`);
  }

  async syncTemplate() {
    await this.sandbox.writeFiles(
      templateFiles().map((f) => ({ path: `${ROOT}/${f.path}`, content: typeof f.content === "string" ? f.content : new Uint8Array(f.content) })),
    );
  }

  async ensureDevServer() {
    const check = await this.sandbox.runCommand({ cmd: "sh", args: ["-c", `curl -sf -o /dev/null http://localhost:${PORT}/ && echo up || echo down`] });
    if ((await check.stdout()).trim() === "up") return;
    await this.sandbox.runCommand({ cmd: "npx", args: ["vite", "--host", "0.0.0.0", "--port", String(PORT)], cwd: ROOT, detached: true });
    for (let i = 0; i < 40; i++) {
      const ping = await this.sandbox.runCommand({ cmd: "sh", args: ["-c", `curl -sf -o /dev/null http://localhost:${PORT}/ && echo up || echo down`] });
      if ((await ping.stdout()).trim() === "up") return;
      await new Promise((r) => setTimeout(r, 250));
    }
    throw new Error("Preview server did not start");
  }

  async readFile(path: string) {
    const buf = await this.sandbox.readFileToBuffer({ path, cwd: ROOT });
    return buf ? buf.toString("utf8") : null;
  }

  async writeFile(path: string, content: string) {
    await this.sandbox.writeFiles([{ path: `${ROOT}/${path}`, content }]);
    if (path === "src/site.json") await this.syncStock(content);
  }

  /** Copies in the sample photos the site uses (the library itself stays out of the sandbox). */
  private async syncStock(siteJson?: string | null) {
    const json = siteJson ?? (await this.readFile("src/site.json"));
    // Each photo is sent to a sandbox once; later edits and builds only send what is new.
    const files = (json ? stockFilesFor(json) : []).filter((f) => !this.stockSent.has(f.path));
    for (const f of files) this.stockSent.add(f.path);
    if (files.length) await this.sandbox.writeFiles(files.map((f) => ({ path: `${ROOT}/${f.path}`, content: new Uint8Array(f.content as Buffer) })));
  }

  async deleteFile(path: string) {
    await this.sandbox.runCommand({ cmd: "rm", args: ["-f", "--", path], cwd: ROOT });
  }

  async listFiles() {
    const res = await this.sandbox.runCommand({ cmd: "find", args: ["src", "public", "-type", "f"], cwd: ROOT });
    return (await res.stdout()).split("\n").map((s) => s.trim()).filter(Boolean).sort();
  }

  /** Puts back every locked template file (configs, scripts, schema), in case build-time code changed them. */
  async syncLocked() {
    await this.sandbox.writeFiles(
      lockedTemplateFiles().map((f) => ({ path: `${ROOT}/${f.path}`, content: typeof f.content === "string" ? f.content : new Uint8Array(f.content) })),
    );
    await this.syncStock();
  }

  async runBuild(opts: { timeoutMs?: number } = {}): Promise<BuildResult> {
    const started = Date.now();
    await this.syncLocked();
    // Killed (SIGKILL) by the sandbox at the limit, like Docker's: a build may run code written for the site.
    const res = await this.sandbox.runCommand({ cmd: "npm", args: ["run", "build", "--silent"], cwd: ROOT, timeoutMs: opts.timeoutMs ?? BUILD_TIMEOUT_MS });
    const output = `${await res.stdout()}\n${await res.stderr()}`.trim();
    return { ok: res.exitCode === 0, output: tail(output, 6000), durationMs: Date.now() - started };
  }

  async buildForPublish(env: Record<string, string>) {
    const started = Date.now();
    await this.syncLocked();
    const res = await this.sandbox.runCommand({ cmd: "npm", args: ["run", "build", "--silent"], cwd: ROOT, env, timeoutMs: BUILD_TIMEOUT_MS });
    const output = tail(`${await res.stdout()}\n${await res.stderr()}`.trim(), 6000);
    if (res.exitCode !== 0) return { ok: false, output, durationMs: Date.now() - started, files: [] };
    const packed = await this.packedDist();
    // Too big to publish: a clear failure, not a slower way to read the same bytes.
    if (packed === "too_large") throw new Error("site_too_large");
    const files = packed ?? (await this.distOneByOne());
    return { ok: true, output, durationMs: Date.now() - started, files };
  }

  /** dist/ as one gzipped archive (one command and one download instead of one per file). */
  private async packedDist(): Promise<PublishFile[] | "too_large" | null> {
    const archive = `/tmp/gojo-dist-${randomBytes(6).toString("hex")}.tgz`;
    try {
      const pack = await this.sandbox.runCommand({ cmd: "tar", args: ["-czf", archive, "--format=ustar", "--", "dist"], cwd: ROOT });
      if (pack.exitCode !== 0) return null;
      // Its size is checked before anything is downloaded: a site this big can't be published at all.
      const size = Number((await (await this.sandbox.runCommand({ cmd: "stat", args: ["-c", "%s", "--", archive] })).stdout()).trim());
      if (!Number.isSafeInteger(size)) return null;
      if (size > MAX_PACK_BYTES) return "too_large";
      const data = await this.sandbox.readFileToBuffer({ path: archive });
      return data ? distFromArchive(untar(gunzipSync(data, { maxOutputLength: MAX_PACK_BYTES }))) : null;
    } catch (e) {
      console.warn("dist archive unreadable, reading files one by one", e instanceof Error ? e.message : e);
      return null;
    } finally {
      await this.sandbox.runCommand({ cmd: "rm", args: ["-f", "--", archive] }).catch(() => undefined);
    }
  }

  /** File by file, sizes checked first: nothing over the publish caps is downloaded. */
  private async distOneByOne(): Promise<PublishFile[]> {
    const list = await this.sandbox.runCommand({ cmd: "find", args: ["dist", "-type", "f", "-printf", "%s %p\\n"], cwd: ROOT });
    const entries = (await list.stdout())
      .split("\n")
      .map((s) => /^(\d+) (dist\/.+)$/.exec(s.trim()))
      .filter((m): m is RegExpExecArray => m !== null)
      .slice(0, MAX_BUILT_FILES)
      .map((m) => ({ size: Number(m[1]), path: m[2]! }));
    if (entries.some((e) => e.size > MAX_FILE_BYTES) || entries.reduce((n, e) => n + e.size, 0) > MAX_PACK_BYTES) throw new Error("site_too_large");
    const paths = entries.map((e) => e.path);
    const read = await mapLimit(paths, 6, async (p): Promise<PublishFile | null> => {
      const data = await this.sandbox.readFileToBuffer({ path: p, cwd: ROOT });
      if (data && data.length > MAX_FILE_BYTES) throw new Error("site_too_large");
      return data ? { path: p.replace(/^dist\//, ""), data } : null;
    });
    return read.filter((f): f is PublishFile => f !== null);
  }

  async writeAssets(files: { path: string; data: Buffer }[]) {
    const safe = files.filter((f) => /^public\/images\/[\w.-]+\.webp$/.test(f.path));
    if (safe.length) await this.sandbox.writeFiles(safe.map((f) => ({ path: `${ROOT}/${f.path}`, content: new Uint8Array(f.data) })));
  }

  async snapshotFiles() {
    const files: Record<string, string> = {};
    for (const path of await this.listFiles()) {
      if (!isVersionedPath(path)) continue;
      const content = await this.readFile(path);
      if (content !== null) files[path] = content;
    }
    return files;
  }

  async restoreFiles(files: Record<string, string>) {
    const current = await this.listFiles();
    const stale = current.filter((p) => isVersionedPath(p) && !(p in files));
    if (stale.length) await this.sandbox.runCommand({ cmd: "rm", args: ["-f", "--", ...stale], cwd: ROOT });
    const entries = Object.entries(files).filter(([p]) => isVersionedPath(p));
    if (entries.length) await this.sandbox.writeFiles(entries.map(([path, content]) => ({ path: `${ROOT}/${path}`, content })));
    await this.syncStock(files["src/site.json"]);
  }

  async stop() {
    await this.sandbox.stop();
  }
}

function tail(text: string, max: number) {
  return text.length > max ? text.slice(-max) : text;
}
