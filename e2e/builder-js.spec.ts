import { gzipSync } from "node:zlib";
import { expect, test, type Page } from "@playwright/test";
import { buildFirst, signIn } from "./helpers";

// The builder's first-load JS in a browser (decision 2026-12-09): every script fetched before
// `load`, gzipped at zlib's default level, under 190 KiB. scripts/route-js.mjs checks the build's
// entry chunks in CI; this also counts `next/dynamic` parts that render on the server and so load
// during hydration, which depend on the site's state. Idle preloads after `load` aren't counted.
const BUDGET = 190 * 1024;

async function scriptsBeforeLoad(page: Page, url: string) {
  const sizes = new Map<string, Promise<number>>();
  const onResponse = (r: import("@playwright/test").Response) => {
    if (r.request().resourceType() === "script" && !sizes.has(r.url())) sizes.set(r.url(), r.body().then((b) => gzipSync(b).length, () => 0));
  };
  await page.goto("about:blank");
  page.on("response", onResponse);
  await page.goto(url, { waitUntil: "load" });
  page.off("response", onResponse);
  const all = await Promise.all(sizes.values());
  return all.reduce((s, n) => s + n, 0);
}

test("the builder's first-load JS stays under 190 KiB, before and after the first build", async ({ page }, info) => {
  test.skip(info.project.name !== "mobile", "Same bundle on every device; measured once.");
  test.setTimeout(120_000);
  await signIn(page, { contact: `builder-js-${Date.now().toString(36)}@example.com` });
  await page.getByRole("button", { name: "Start a new site" }).click();
  await expect(page).toHaveURL(/\/en\/build\/[0-9a-f-]{36}$/);
  const url = page.url();

  // A new site: template setup and language choice are on screen.
  const fresh = await scriptsBeforeLoad(page, url);
  console.log(`builder JS, new site: ${fresh} B`);
  expect(fresh, "new site").toBeLessThanOrEqual(BUDGET);

  // After the first build: the preview, version and ready parts are on screen.
  const chat = page.getByRole("textbox", { name: "Your message" });
  // Just reloaded: text typed before the page hydrates is lost, so type until Send turns on.
  const send = page.getByRole("button", { name: "Send", exact: true });
  await expect(async () => {
    await chat.fill("");
    await chat.fill("Budget Bakery");
    await expect(send).toBeEnabled({ timeout: 1_000 });
  }).toPass({ timeout: 30_000 });
  await send.click();
  await buildFirst(page);
  await expect(page.getByText("Saved as version 1").first()).toBeVisible({ timeout: 30_000 });
  const built = await scriptsBeforeLoad(page, url);
  console.log(`builder JS, built site: ${built} B`);
  expect(built, "built site").toBeLessThanOrEqual(BUDGET);
});
