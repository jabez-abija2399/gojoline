import "server-only";
import { BUILD_TIMEOUT_MS, type BuildResult } from "@/lib/agent/workspace";
import { isVersionedPath, lockedTemplateFiles, stockFilesFor, type TemplateFile } from "@/lib/template/files";
import { PREVIEW_PARAM, signPreview, untar } from "@/deploy/server/runner/lib";
import type { PublishFile } from "@/lib/providers/publish/types";
import { checkedListing, distFromArchive, mapLimit, TooManyFiles, tooManyFilesOutput } from "./dist";
import type { SandboxProvider, SiteSandbox } from "./types";

const PORT = 5173;
/** How long a preview pass works (the builder asks for a fresh one each time it opens). */
const PASS_SECONDS = 12 * 3600;

export interface RunnerConfig {
  /** The runner on the private compose network, e.g. http://runner:7070. */
  url: string;
  secret: string;
  fetch?: typeof fetch;
}

interface ExecResult {
  exitCode: number;
  stdout: string;
  stderr: string;
}

/** The runner's small HTTP API (deploy/server/runner/server.ts). */
export class RunnerClient {
  constructor(private config: RunnerConfig) {}

  async call<T>(path: string, body: Record<string, unknown>, timeoutMs = 120_000): Promise<T> {
    const res = await (this.config.fetch ?? fetch)(`${this.config.url.replace(/\/$/, "")}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${this.config.secret}` },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) throw new Error(`runner ${path} answered ${res.status}`);
    return (await res.json()) as T;
  }

  /** A binary answer (an archive), or only the status when the runner refused. */
  async raw(path: string, body: Record<string, unknown>, timeoutMs = 90_000): Promise<{ status: number; data: Buffer | null }> {
    const res = await (this.config.fetch ?? fetch)(`${this.config.url.replace(/\/$/, "")}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${this.config.secret}` },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) return { status: res.status, data: null };
    return { status: res.status, data: Buffer.from(await res.arrayBuffer()) };
  }
}

/**
 * One Docker container per project on our own server, started by the runner: the site template
 * with its packages, no internet, not root, capped memory and CPU. Its live preview is served by
 * Caddy on its own origin (https://gojo-<id>.preview.<domain>), never on the app's.
 */
export class DockerSandboxProvider implements SandboxProvider {
  private client: RunnerClient;
  constructor(private config: RunnerConfig) {
    this.client = new RunnerClient(config);
  }

  async open(projectId: string, files: Record<string, string> | null): Promise<SiteSandbox> {
    const opened = await this.client.call<{ name: string; fresh: boolean; previewHost: string | null }>("/open", { project: projectId });
    if (!opened.previewHost || !/^gojo-[0-9a-f-]{36}\.preview\.[a-z0-9.-]+$/.test(opened.previewHost)) throw new Error("Unexpected preview host");
    const pass = signPreview(this.config.secret, opened.name, Math.floor(Date.now() / 1000) + PASS_SECONDS);
    const site = new DockerSiteSandbox(this.client, projectId, opened.name, opened.previewHost, pass, opened.fresh === true);
    // The image already holds this deployment's template: only the saved version is written in.
    if (files) await site.restoreFiles(files);
    await site.ensureDevServer();
    return site;
  }
}

/**
 * One build at a time per site, in this process (the app runs as one process on our server). Builds
 * write the same dist/ folder, which a publish then reads. Preview warm-ups are not in this queue:
 * a real build never waits for one. Inside the workspace, scripts/build-turn.mjs stops a running
 * warm-up when a real build starts and makes a warm-up give way to a running build, so it also holds
 * for builds left running by an earlier app process (after a deploy).
 */
const building = new Map<string, Promise<unknown>>();

export async function oneBuildAtATime<T>(project: string, fn: () => Promise<T>): Promise<T> {
  for (let ahead = building.get(project); ahead; ahead = building.get(project)) await ahead.catch(() => undefined);
  const run = fn();
  building.set(project, run);
  try {
    return await run;
  } finally {
    if (building.get(project) === run) building.delete(project);
  }
}

/** Whether a build of this site is running now. */
export function isBuilding(project: string): boolean {
  return building.has(project);
}

/** The site whose preview is being warmed now: one at a time on the whole server (each takes a CPU). */
let warming: string | null = null;
/** A warm-up stops after this long; it is only ever a head start. */
export const WARM_TIMEOUT_S = 120;

const b64 = (c: string | Buffer) => (typeof c === "string" ? Buffer.from(c, "utf8") : c).toString("base64");

export class DockerSiteSandbox implements SiteSandbox {
  private stockSent = new Set<string>();
  constructor(
    private client: RunnerClient,
    private project: string,
    readonly id: string,
    private host: string,
    private pass: string,
    /** Started by this open (it had stopped while idle, or never ran): its preview has no finished copy yet. */
    private fresh = false,
  ) {}

  /** The owner's preview: Caddy lets it through only with this pass (the runner's /gate). */
  get previewUrl() {
    return `https://${this.host}/?${PREVIEW_PARAM}=${encodeURIComponent(this.pass)}`;
  }

  private exec(cmd: string[], opts: { cwd?: string; env?: Record<string, string>; timeoutS?: number } = {}) {
    const timeoutS = opts.timeoutS ?? 120;
    return this.client.call<ExecResult>("/exec", { project: this.project, cmd, cwd: opts.cwd, env: opts.env, timeoutS }, (timeoutS + 30) * 1000);
  }

  private async write(files: TemplateFile[]) {
    if (files.length === 0) return;
    await this.client.call("/write", { project: this.project, files: files.map((f) => ({ path: f.path, data: b64(f.content) })) });
  }

  async ensureDevServer() {
    const ping = ["node", "-e", `fetch("http://127.0.0.1:${PORT}/").then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))`];
    // The container starts Vite itself; wait for it to answer.
    for (let i = 0; i < 60; i++) {
      if ((await this.exec(ping, { timeoutS: 10 })).exitCode === 0) return;
      await new Promise((r) => setTimeout(r, 500));
    }
    throw new Error("Preview server did not start");
  }

  async readFile(path: string) {
    const r = await this.client.call<{ data: string | null }>("/read", { project: this.project, path });
    return r.data === null ? null : Buffer.from(r.data, "base64").toString("utf8");
  }

  async writeFile(path: string, content: string) {
    await this.write([{ path, content }]);
    if (path === "src/site.json") await this.syncStock(content);
  }

  /** Copies in the sample photos the site uses (the library itself stays out of the workspace). */
  private async syncStock(siteJson?: string | null) {
    const json = siteJson ?? (await this.readFile("src/site.json"));
    const files = (json ? stockFilesFor(json) : []).filter((f) => !this.stockSent.has(f.path));
    for (const f of files) this.stockSent.add(f.path);
    await this.write(files);
  }

  async deleteFile(path: string) {
    await this.exec(["rm", "-f", "--", path]);
  }

  async listFiles() {
    const res = await this.exec(["find", "src", "public", "-type", "f"]);
    return res.stdout.split("\n").map((s) => s.trim()).filter(Boolean).sort();
  }

  /** Puts back every locked template file (configs, scripts, schema), in case build-time code changed them. */
  private async syncLocked() {
    await this.write(lockedTemplateFiles());
    await this.syncStock();
  }

  async runBuild(opts: { timeoutMs?: number } = {}): Promise<BuildResult> {
    return oneBuildAtATime(this.project, () => this.build(opts));
  }

  private async build(opts: { timeoutMs?: number }): Promise<BuildResult> {
    const started = Date.now();
    await this.syncLocked();
    const res = await this.exec(["npm", "run", "build", "--silent"], { timeoutS: Math.ceil((opts.timeoutMs ?? BUILD_TIMEOUT_MS) / 1000) });
    return { ok: res.exitCode === 0, output: tail(`${res.stdout}\n${res.stderr}`.trim(), 6000), durationMs: Date.now() - started };
  }

  /**
   * A workspace this open started has no finished copy for its preview: build one in the
   * background (scripts/preview-warm.mjs; nothing when the copy is current or the same files failed
   * before). Only for a just-started workspace, whose image already holds this deployment's template:
   * nothing is written first, since rewriting the template's build files restarts the preview's dev
   * server while the owner is loading it. Skipped while another warm-up runs on the server or a
   * build of this site runs; a real build that starts meanwhile stops it (scripts/build-turn.mjs).
   */
  async warmPreview() {
    if (!this.fresh || warming !== null || isBuilding(this.project)) return;
    this.fresh = false;
    warming = this.project;
    try {
      const res = await this.exec(["node", "scripts/preview-warm.mjs"], { timeoutS: WARM_TIMEOUT_S });
      if (res.exitCode !== 0) console.warn("preview warm-up build failed", this.project, res.exitCode, tail(`${res.stdout}\n${res.stderr}`.trim(), 800));
    } finally {
      warming = null;
    }
  }

  async buildForPublish(env: Record<string, string>) {
    return oneBuildAtATime(this.project, () => this.publishBuild(env));
  }

  private async publishBuild(env: Record<string, string>) {
    const started = Date.now();
    await this.syncLocked();
    const res = await this.exec(["npm", "run", "build", "--silent"], { env, timeoutS: BUILD_TIMEOUT_MS / 1000 });
    const output = tail(`${res.stdout}\n${res.stderr}`.trim(), 6000);
    if (res.exitCode !== 0) return { ok: false, output, durationMs: Date.now() - started, files: [] };
    try {
      const files = (await this.packedDist()) ?? (await this.distOneByOne());
      return { ok: true, output, durationMs: Date.now() - started, files };
    } catch (e) {
      if (e instanceof TooManyFiles) return { ok: false, output: tooManyFilesOutput(e.count), durationMs: Date.now() - started, files: [] };
      throw e;
    }
  }

  /**
   * dist/ in one archive (the runner's /pack). Too big (413) is final: `site_too_large`. Null (read
   * the files one by one) for an older runner without /pack (404), a folder tar can't pack (500:
   * a name too long for ustar) or an archive that arrived damaged or cut off.
   */
  private async packedDist(): Promise<PublishFile[] | null> {
    let archive: Buffer | null;
    try {
      const r = await this.client.raw("/pack", { project: this.project, dir: "dist" });
      if (r.status === 413) throw new Error("site_too_large");
      archive = r.data;
    } catch (e) {
      if (e instanceof Error && e.message === "site_too_large") throw e;
      console.warn("dist archive unavailable, reading files one by one", e instanceof Error ? e.message : e);
      return null;
    }
    if (!archive) return null;
    try {
      return distFromArchive(untar(archive));
    } catch (e) {
      if (e instanceof TooManyFiles) throw e;
      console.warn("dist archive unreadable, reading files one by one", e instanceof Error ? e.message : e);
      return null;
    }
  }

  /** File by file, sizes and count checked first (nothing over the caps is read). */
  private async distOneByOne(): Promise<PublishFile[]> {
    const list = await this.exec(["find", "dist", "-type", "f", "-printf", "%s %p\\n"]);
    const paths = checkedListing(list.stdout);
    const read = await mapLimit(paths, 4, async (p): Promise<PublishFile | null> => {
      const r = await this.client.call<{ data: string | null }>("/read", { project: this.project, path: p });
      return r.data === null ? null : { path: p.replace(/^dist\//, ""), data: Buffer.from(r.data, "base64") };
    });
    return read.filter((f): f is PublishFile => f !== null);
  }

  async writeAssets(files: { path: string; data: Buffer }[]) {
    await this.write(files.filter((f) => /^public\/images\/[\w.-]+\.webp$/.test(f.path)).map((f) => ({ path: f.path, content: f.data })));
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
    if (stale.length) await this.exec(["rm", "-f", "--", ...stale]);
    await this.write(Object.entries(files).filter(([p]) => isVersionedPath(p)).map(([path, content]) => ({ path, content })));
    await this.syncStock(files["src/site.json"]);
  }

  async stop() {
    await this.client.call("/stop", { project: this.project });
  }
}

function tail(text: string, max: number) {
  return text.length > max ? text.slice(-max) : text;
}
