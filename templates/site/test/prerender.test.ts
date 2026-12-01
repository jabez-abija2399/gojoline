import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const script = new URL("../scripts/prerender.mjs", import.meta.url).pathname;

/** A fake build whose server bundle renders pages with `body` (the part code written for a site could do). */
function run(body: string, top = "") {
  const dir = mkdtempSync(join(tmpdir(), "prerender-"));
  mkdirSync(join(dir, "dist"));
  mkdirSync(join(dir, "dist-ssr"));
  writeFileSync(join(dir, "dist", "index.html"), '<html lang="<!--app-lang-->"><head><!--app-head--></head><body><!--app-html--></body></html>');
  writeFileSync(
    join(dir, "dist-ssr", "entry-server.js"),
    `${top}
export async function prepare() {}
export function routes() { return ["/"]; }
export function siteUrl() { return undefined; }
export function render(url) { ${body} }`,
  );
  const started = Date.now();
  const r = spawnSync("node", [script], { cwd: dir, encoding: "utf8", timeout: 60_000, env: { ...process.env, GOJO_SECRET: "s3cret-token" } });
  return { status: r.status, out: `${r.stdout}${r.stderr}`, ms: Date.now() - started, html: () => readFileSync(join(dir, "dist", "index.html"), "utf8") };
}

const page = (html: string) => `return { url, lang: "en", html: ${html}, head: "", htmlAttrs: { lang: "en", style: "" } };`;

describe("prerendering code written for a site", () => {
  it("renders pages and ends", () => {
    const r = run(page('"<p>Hi</p>"'));
    expect(r.status).toBe(0);
    expect(r.html()).toContain("<p>Hi</p>");
  });

  it("sees no environment (no secrets), only NODE_ENV", () => {
    const r = run(page("JSON.stringify(Object.keys(process.env))"));
    expect(r.status).toBe(0);
    expect(r.html()).not.toContain("GOJO_SECRET");
  });

  it("ends although the code starts a timer while rendering", () => {
    const r = run(page('"<p>x</p>"'), "setInterval(() => {}, 10); setTimeout(() => {}, 100000);");
    expect(r.status).toBe(0);
    expect(r.ms).toBeLessThan(20_000);
  });

  it("stops a page that never finishes, clearly, within the time limit", () => {
    const r = run("for (;;) {}");
    expect(r.status).toBe(1);
    expect(r.out).toMatch(/The page \/ took longer than 10 s/);
    expect(r.ms).toBeLessThan(30_000);
  }, 40_000);

  it("stops a page that takes all the memory", () => {
    const r = run("const xs = []; for (;;) xs.push(new Array(1e6).fill(1));");
    expect(r.status).toBe(1);
    expect(r.out).toMatch(/out of memory|took longer/);
  }, 60_000);
});
