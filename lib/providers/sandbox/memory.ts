import { MemoryWorkspace } from "@/lib/agent/workspace";
import { isVersionedPath } from "@/lib/template/files";
import type { SandboxProvider, SiteSandbox } from "./types";

/**
 * In-process stand-in for tests and e2e: no real build or preview. Builds "fail" when
 * src/site.ts contains the marker BROKEN so failure paths can be exercised.
 */
export class MemorySandboxProvider implements SandboxProvider {
  private sandboxes = new Map<string, MemorySiteSandbox>();
  constructor(private starter: Record<string, string>) {}

  async open(projectId: string, files: Record<string, string> | null): Promise<SiteSandbox> {
    let sb = this.sandboxes.get(projectId);
    if (!sb) {
      sb = new MemorySiteSandbox(projectId, { ...this.starter });
      this.sandboxes.set(projectId, sb);
    }
    if (files) await sb.restoreFiles(files);
    return sb;
  }
}

/** The special sections in a site.json, with their headings (what the stand-in build shows of them). */
function customSections(json: string | undefined): { id: string; heading: Partial<Record<"en" | "am", string>> }[] {
  try {
    const site = JSON.parse(json ?? "{}") as { pages?: { sections?: { type?: unknown; id?: unknown; content?: { heading?: Partial<Record<"en" | "am", string>> } }[] }[] };
    return (site.pages ?? []).flatMap((p) => (p.sections ?? []).flatMap((s) => (s.type === "custom" && typeof s.id === "string" && /^[a-z][a-z0-9-]{1,40}$/.test(s.id) ? [{ id: s.id, heading: s.content?.heading ?? {} }] : [])));
  } catch {
    return [];
  }
}

class MemorySiteSandbox extends MemoryWorkspace implements SiteSandbox {
  constructor(
    readonly id: string,
    files: Record<string, string>,
  ) {
    super(files, (f) => (f.get("src/site.json")?.includes("BROKEN") ? { ok: false, output: "site.name: broken" } : { ok: true, output: "" }));
  }
  get previewUrl() {
    return `about:blank#${this.id}`;
  }
  async snapshotFiles() {
    return Object.fromEntries([...this.files].filter(([p]) => isVersionedPath(p)));
  }
  async restoreFiles(files: Record<string, string>) {
    for (const p of [...this.files.keys()]) if (isVersionedPath(p) && !(p in files)) this.files.delete(p);
    for (const [p, c] of Object.entries(files)) if (isVersionedPath(p)) this.files.set(p, c);
  }
  async stop() {}
  readonly assets = new Map<string, Buffer>();
  async writeAssets(files: { path: string; data: Buffer }[]) {
    for (const f of files) this.assets.set(f.path, f.data);
  }
  /** The settings of the last publish build (e2e builds the real site with them: /api/test/site). */
  publishEnv: Record<string, string> | null = null;
  async buildForPublish(env: Record<string, string>) {
    this.publishEnv = { ...env };
    const build = await this.runBuild();
    if (!build.ok) return { ...build, files: [] };
    const name = /"en": "([^"]*)"/.exec(this.files.get("src/site.json") ?? "")?.[1] ?? "Site";
    const clean = (s: string) => s.replace(/[<>&"]/g, "");
    const custom = customSections(this.files.get("src/site.json"));
    const page = (lang: "en" | "am") =>
      `<!doctype html><html lang="${lang}"><head><title>${clean(name)}</title><script type="module" src="/assets/index-test.js"></script></head><body><h1>${clean(name)}</h1>${custom.map((s) => `<section id="${s.id}" data-custom="${s.id}" class="custom-section section"><h2>${clean(s.heading[lang] ?? "")}</h2></section>`).join("")}<footer><a href="${env.VITE_REPORT_URL ?? ""}">Report</a></footer></body></html>`;
    const files: { path: string; data: Buffer }[] = [{ path: "index.html", data: Buffer.from(page("en")) }, { path: "assets/index-test.js", data: Buffer.from("console.log(1)") }];
    // A site with special sections also gets its Amharic page and a stylesheet (the admin's preview reads them).
    if (custom.length) files.push({ path: "am/index.html", data: Buffer.from(page("am")) }, { path: "assets/index-test.css", data: Buffer.from(".custom-section{padding:16px}") });
    // Like Vite, everything in public/images/ goes into the build as it is in the sandbox.
    for (const [p, data] of this.assets) files.push({ path: p.replace(/^public\//, ""), data });
    // And the library photos the site uses (publishing swaps in the library's own bytes).
    const stock = new Set([...(this.files.get("src/site.json") ?? "").matchAll(/"\/stock\/([a-z0-9-]+\.webp)"/g)].map((m) => m[1]!));
    for (const name of stock) files.push({ path: `stock/${name}`, data: Buffer.from("stock") });
    return { ...build, files };
  }
}
