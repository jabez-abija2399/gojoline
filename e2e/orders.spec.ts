import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { extname, join } from "node:path";
import { expect, test, type BrowserContext, type Page, type TestInfo } from "@playwright/test";
import { expectNoHorizontalScroll, expectNoSeriousA11yIssues, signIn } from "./helpers";

/** Signs in, builds a site that takes orders (the e2e AI turns ordering on for "with orders") and publishes it. */
async function orderingSite(page: Page, info: TestInfo): Promise<string> {
  await signIn(page);
  await page.getByRole("button", { name: "Start a new site" }).click();
  const chat = page.getByRole("textbox", { name: "Your message" });
  await chat.fill("Bole Buna with orders");
  await chat.press("Enter");
  await expect(page.getByText("Saved as version 1").first()).toBeVisible();
  const projectId = page.url().split("/").pop()!;
  await page.getByRole("button", { name: "Publish", exact: true }).click();
  const address = page.getByLabel("Your site's address");
  await expect(address).toHaveValue(/\w/);
  const slug = `ord-${info.project.name}-${Date.now().toString(36)}`;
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
 * basket and order page talk to this server's Data API for real.
 */
async function serveSite(context: BrowserContext, info: TestInfo, site: { origin: string; siteKey: string; siteJson: string; projectId: string }) {
  const template = join(process.cwd(), "templates", "site");
  if (!existsSync(join(template, "node_modules"))) throw new Error("Install the site template first: npm ci --prefix templates/site");
  const work = join(mkdtempSync(join(tmpdir(), "gojo-orders-e2e-")), "site");
  cpSync(template, work, { recursive: true, filter: (src) => !/[/\\](node_modules|dist|dist-ssr)$/.test(src) });
  symlinkSync(join(template, "node_modules"), join(work, "node_modules"), "dir");
  writeFileSync(join(work, "src", "site.json"), site.siteJson);
  const env = { ...process.env, VITE_DATA_API_URL: String(info.project.use.baseURL), VITE_SITE_ID: site.projectId, VITE_SITE_KEY: site.siteKey, VITE_SITE_URL: site.origin };
  execFileSync("npx", ["vite", "build"], { cwd: work, env, stdio: "pipe" });
  execFileSync("npx", ["vite", "build", "--ssr", "src/entry-server.tsx", "--outDir", "dist-ssr"], { cwd: work, env, stdio: "pipe" });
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
  return () => rmSync(join(work, ".."), { recursive: true, force: true });
}

test("orders: placed on the site, paid by transfer, confirmed by the owner, followed on the order page", async ({ page }, info) => {
  test.setTimeout(240_000);
  const projectId = await orderingSite(page, info);
  const creds = await page.request.get(`/api/test/site?projectId=${projectId}`);
  const { siteKey, origin, siteJson } = (await creds.json()) as { siteKey: string; origin: string; siteJson: string };
  expect(JSON.parse(siteJson).ordering).toEqual({ enabled: true, delivery: true });
  const cleanup = await serveSite(page.context(), info, { origin, siteKey, siteJson, projectId });

  try {
    // The customer, on the live site (a phone-width screen in the mobile project).
    const customer = await page.context().newPage();
    // The Data API ignores orders sent within 1.5 s of opening the page (bots); people take longer than a test.
    await customer.clock.install();
    await customer.goto(`${origin}/menu`);
    await customer.getByRole("button", { name: "Add Macchiato to your order" }).click();
    await customer.getByRole("button", { name: /^View order/ }).click();
    const sheet = customer.getByRole("dialog", { name: "Your order" });
    await expect(sheet.getByRole("button", { name: "Place order" })).toBeVisible();
    // Name and phone are needed to place it; the sheet says so next to each field.
    await sheet.getByRole("button", { name: "Place order" }).click();
    await expect(sheet.getByText("Please write your name.")).toBeVisible();
    await expect(sheet.getByLabel("Your name")).toBeFocused();
    await sheet.getByLabel("Your name").fill("Abebe");
    await sheet.getByLabel("Your phone").fill("0911 22 33 44");
    await customer.clock.fastForward(2000);
    await sheet.getByRole("button", { name: "Place order" }).click();
    await expect(sheet.getByText("Order placed")).toBeVisible();
    await expect(sheet.getByText("A-0001", { exact: true })).toBeVisible();
    // What the server priced, and a way to keep the secret link.
    await expect(sheet.locator(".order-done .order-total")).toHaveText("Total50 Birr");
    await expect(sheet.getByRole("button", { name: "Copy my order link" })).toBeVisible();
    // The shop's chat still gets it, with the number and the order page, but never the secret link.
    const telegram = decodeURIComponent((await sheet.getByRole("link", { name: "Send order on Telegram" }).getAttribute("href"))!);
    expect(telegram).toContain("I placed order A-0001 on your website");
    expect(telegram).toContain(`Order page: ${origin}/track-order\n`);
    expect(telegram).not.toContain("#n=");
    await expectNoHorizontalScroll(customer);
    await sheet.getByRole("link", { name: "Open my order page" }).click();

    await expect(customer).toHaveURL(new RegExp(`^${origin}/track-order#n=A-0001&t=[\\w-]{43}$`));
    await expect(customer.getByRole("heading", { level: 1, name: "Order A-0001" })).toBeVisible();
    await expect(customer.locator(".order-next-text")).toContainText("Pay 50 Birr to the account below. Check that the name is Bole Buna.");
    await expect(customer.getByText("0911 223 344")).toBeVisible();
    await customer.getByLabel("Transaction ID").fill("FT24123ABC12");
    await customer.getByRole("button", { name: "Send", exact: true }).click();
    await expect(customer.locator(".order-next-text")).toContainText("The shop is checking your payment (••••BC12)");
    // Focus follows to what the page now says.
    await expect(customer.locator(".order-next-text")).toBeFocused();
    await expectNoHorizontalScroll(customer);
    // The phone call bar is fixed to the bottom of the screen: after focus scrolled the next step
    // into view, whatever sits behind it at that moment counts as covered (axe target-size; seen in
    // CI as Refresh). Check the page as it opens, and check separately that Refresh, brought into
    // view as the keyboard does, stops above the bar (scroll-padding on the order page).
    await customer.evaluate(() => window.scrollTo(0, 0));
    await expectNoSeriousA11yIssues(customer);
    const refresh = customer.getByRole("button", { name: "Refresh" });
    await refresh.focus();
    expect(await refresh.evaluate((b) => {
      const r = b.getBoundingClientRect();
      return document.elementFromPoint(r.left + r.width / 2, r.bottom - 4) === b;
    })).toBe(true);

    // The browser's total is never trusted: the server priced it from the published menu.
    const url = new URL(customer.url());
    const token = new URLSearchParams(url.hash.slice(1)).get("t")!;
    const tracked = await page.request.get(`/api/public/sites/${projectId}/orders/A-0001`, { headers: { Origin: origin, "X-Site-Key": siteKey, "X-Order-Token": token } });
    expect(await tracked.json()).toMatchObject({ status: "payment_claimed", totalMinor: 5000, currency: "ETB" });
    // The secret is refused in the address (it would be logged on the way).
    expect((await page.request.get(`/api/public/sites/${projectId}/orders/A-0001?t=${token}&key=${encodeURIComponent(siteKey)}`, { headers: { Origin: origin } })).status()).toBe(400);
    const forged = await page.request.post(`/api/public/sites/${projectId}/orders`, {
      headers: { Origin: origin, "X-Site-Key": siteKey, "X-Real-IP": `10.9.${info.parallelIndex}.1` },
      data: { lines: [{ item: "macchiato", qty: 1, price: 1 }], total: 1, method: "pickup", name: "Test", phone: "0911223344", _hp: "", _ms: 5000 },
    });
    expect(await forged.json()).toMatchObject({ number: "A-0002", totalMinor: 5000 });
    expect((await page.request.post(`/api/public/sites/${projectId}/orders`, { headers: { Origin: "https://evil.example", "X-Site-Key": siteKey }, data: {} })).status()).toBe(403);

    // The owner checks their statement and confirms, on the dashboard.
    await page.goto(`/en/dashboard/${projectId}?tab=messages`);
    const orders = page.getByRole("region", { name: "Orders" });
    // The list itself, before any order is opened.
    await expectNoSeriousA11yIssues(page);
    await orders.getByRole("button", { name: /^Open order A-0001\b/ }).click();
    const detail = page.getByRole("dialog", { name: "Order A-0001" });
    await expect(detail.getByText("Telebirr · FT24123ABC12 · for 50 Birr")).toBeVisible();
    await expect(detail.getByText("0911 22 33 44")).toBeVisible();
    await expectNoSeriousA11yIssues(page);
    await expectNoHorizontalScroll(page);
    await expect(detail.getByText("Before you confirm: check that your Telebirr account shows 50 Birr with transaction ID FT24123ABC12.")).toBeVisible();
    await detail.getByRole("button", { name: "Confirm payment" }).click();
    await expect(detail.getByRole("status")).toHaveText("Order A-0001 confirmed. The customer sees it on their order page.");
    await expect(detail.getByRole("button", { name: "Ready" })).toBeVisible();
    // Focus moves on to the next action, never lost on the page.
    await expect(detail.getByRole("button", { name: "Ready" })).toBeFocused();

    // The customer's order page shows it after a refresh.
    await customer.getByRole("button", { name: "Refresh" }).click();
    await expect(customer.locator(".order-next-text")).toHaveText("Payment confirmed. Your order is being prepared.");
    // Said to screen readers too, with the time.
    await expect(customer.getByRole("status").filter({ hasText: /^Updated .*: Payment confirmed/ })).toBeVisible();
    await expect(customer.locator('[aria-current="step"]')).toHaveText("Payment confirmed");
    await expectNoHorizontalScroll(customer);

    // Cancel asks first; another order can be cancelled in Amharic.
    await page.goto(`/am/dashboard/${projectId}?tab=messages`);
    const am = page.getByRole("region", { name: "ትዕዛዞች" });
    await am.getByRole("button", { name: /^ትዕዛዝ ክፈት A-0002\b/ }).click();
    await page.getByRole("dialog", { name: "ትዕዛዝ A-0002" }).getByRole("button", { name: "ትዕዛዙን ሰርዝ" }).click();
    await page.getByRole("dialog", { name: "ትዕዛዝ A-0002 ይሰረዝ?" }).getByRole("button", { name: "አዎ፣ ይሰረዝ" }).click();
    await expect(page.getByRole("dialog", { name: "ትዕዛዝ A-0002" }).getByRole("status")).toHaveText("ትዕዛዝ A-0002 ተሰርዟል።");
    await expectNoHorizontalScroll(page);

    // In Amharic on the site too.
    await customer.goto(`${origin}/am/track-order${url.hash}`);
    await expect(customer.getByRole("heading", { level: 1, name: "ትዕዛዝ A-0001" })).toBeVisible();
    await expect(customer.locator(".order-next-text")).toHaveText("ክፍያው ተረጋግጧል። ትዕዛዝዎ እየተዘጋጀ ነው።");
    await expectNoHorizontalScroll(customer);
  } finally {
    cleanup();
  }
});

test("orders: another owner can't see or change them", async ({ page, browser }, info) => {
  const projectId = await orderingSite(page, info);
  const { siteKey, origin } = (await (await page.request.get(`/api/test/site?projectId=${projectId}`)).json()) as { siteKey: string; origin: string };
  const placed = await page.request.post(`/api/public/sites/${projectId}/orders`, {
    headers: { Origin: origin, "X-Site-Key": siteKey, "X-Real-IP": `10.8.${info.parallelIndex}.1` },
    data: { lines: [{ item: "macchiato", qty: 2 }], method: "delivery", address: "Bole", name: "Abebe", phone: "0911223344", _hp: "", _ms: 5000 },
  });
  expect(placed.status()).toBe(201);
  expect((await page.request.get(`/api/projects/${projectId}/orders?status=all`)).status()).toBe(200);

  const other = await browser.newContext();
  const mallory = await other.newPage();
  await signIn(mallory);
  const base = String(info.project.use.baseURL);
  expect((await mallory.request.get(`/api/projects/${projectId}/orders`)).status()).toBe(404);
  expect((await mallory.request.get(`/api/projects/${projectId}/orders/A-0001`)).status()).toBe(404);
  expect((await mallory.request.post(`/api/projects/${projectId}/orders/A-0001`, { data: { action: "confirm" }, headers: { origin: base } })).status()).toBe(404);
  // Without the session's origin (CSRF) even the owner can't act.
  expect((await page.request.post(`/api/projects/${projectId}/orders/A-0001`, { data: { action: "confirm" }, headers: { origin: "https://evil.example" } })).status()).toBe(403);
  const owner = await page.request.get(`/api/projects/${projectId}/orders/A-0001`);
  expect((await owner.json()).order).toMatchObject({ status: "placed", phone: "0911223344", address: "Bole" });
  await other.close();
});
