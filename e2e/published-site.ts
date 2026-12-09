import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { extname, join } from "node:path";
import { expect, type BrowserContext, type Page, type TestInfo } from "@playwright/test";
import { buildFirst, signIn } from "./helpers";

/** Signs in, builds a site from `prompt` with the e2e AI and publishes it at a fresh address; returns its project id. */
export async function publishedSite(page: Page, info: TestInfo, prompt: string, prefix: string): Promise<string> {
  await signIn(page);
  await page.getByRole("button", { name: "Start a new site" }).click();
  const chat = page.getByRole("textbox", { name: "Your message" });
  await chat.fill(prompt);
  await chat.press("Enter");
  await buildFirst(page);
  await expect(page.getByText("Saved as version 1").first()).toBeVisible();
  const projectId = page.url().split("/").pop()!;
  await page.getByRole("button", { name: /^Publish( changes)?$/ }).click();
  const address = page.getByLabel("Your site's address");
  await expect(address).toHaveValue(/\w/);
  const slug = `${prefix}-${info.project.name}-${Date.now().toString(36)}`;
  await expect(async () => {
    await address.fill(slug);
    await expect(address).toHaveValue(slug, { timeout: 1000 });
  }).toPass();
  await page.getByRole("button", { name: "Publish now" }).click();
  await expect(page.getByRole("heading", { name: "Your site is live!" })).toBeVisible();
  await page.getByRole("button", { name: "Close" }).click();
  return projectId;
}

const TYPES: Record<string, string> = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".woff2": "font/woff2", ".svg": "image/svg+xml", ".webp": "image/webp", ".txt": "text/plain", ".xml": "application/xml" };

/**
 * Builds the published site exactly as publishing does (the template, the live version's
 * site.json, the build settings) and serves it at the site's own address in this browser, so its
 * basket, booking sheet and pages talk to this server's Data API for real. Returns a cleanup.
 */
export async function serveSite(context: BrowserContext, info: TestInfo, site: { origin: string; siteKey: string; siteJson: string; projectId: string; reviews?: string | null }) {
  const template = join(process.cwd(), "templates", "site");
  if (!existsSync(join(template, "node_modules"))) throw new Error("Install the site template first: npm ci --prefix templates/site");
  const work = join(mkdtempSync(join(tmpdir(), "gojo-site-e2e-")), "site");
  cpSync(template, work, { recursive: true, filter: (src) => !/[/\\](node_modules|dist|dist-ssr)$/.test(src) });
  symlinkSync(join(template, "node_modules"), join(work, "node_modules"), "dir");
  writeFileSync(join(work, "src", "site.json"), site.siteJson);
  // The approved reviews the last publish baked in (as publishing passes them to the build).
  // GOJO_HYDRATION_CHECK: the pages hydrate with the template's check (src/lib/hydration-check.ts),
  // which logs any difference between a page's markup and what hydrates; nothing else changes.
  const env = { ...process.env, GOJO_HYDRATION_CHECK: "1", VITE_DATA_API_URL: String(info.project.use.baseURL), VITE_SITE_ID: site.projectId, VITE_SITE_KEY: site.siteKey, VITE_SITE_URL: site.origin, ...(site.reviews ? { VITE_REVIEWS: site.reviews } : {}) };
  // The client, the order and booking pages' own small script and the server bundle, as `npm run build` builds them.
  execFileSync("node", ["scripts/vite-builds.mjs"], { cwd: work, env, stdio: "pipe" });
  execFileSync("node", ["scripts/prerender.mjs"], { cwd: work, env, stdio: "pipe" });
  const dist = join(work, "dist");
  // The site is "public" and the test server is on this machine: Chrome asks before such requests.
  await context.grantPermissions(["local-network-access"], { origin: site.origin });
  await context.route(`${site.origin}/**`, (route) => {
    const path = decodeURIComponent(new URL(route.request().url()).pathname);
    const file = join(dist, extname(path) ? path : join(path, "index.html"));
    if (!file.startsWith(dist) || !existsSync(file)) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ status: 200, contentType: TYPES[extname(file)] ?? "application/octet-stream", body: readFileSync(file) });
  });
  // The site's pages must hydrate what was prerendered (each page loads only its own sections'
  // scripts, and the order and booking pages are written to before they hydrate): hydration
  // differences on any of its pages fail the test when it cleans up. Preact's ("Hydration
  // mismatch: …" from the check, "Expected a DOM node of type …" from preact/debug) and, for a
  // React build (GOJO_SITE_RENDERER=react, the rollback), React's.
  const hydration: string[] = [];
  const watch = (p: Page) => {
    const note = (text: string) => {
      if (p.url().startsWith(site.origin) && /hydrat|Expected a DOM node|Minified React error #(418|419|421|422|423|425)\b/i.test(text)) hydration.push(`${p.url()}: ${text.slice(0, 300)}`);
    };
    p.on("console", (m) => m.type() === "error" && note(m.text()));
    p.on("pageerror", (e) => note(String(e)));
  };
  context.pages().forEach(watch);
  context.on("page", watch);
  return () => {
    rmSync(join(work, ".."), { recursive: true, force: true });
    expect(hydration, "hydration errors on the published site").toEqual([]);
  };
}
