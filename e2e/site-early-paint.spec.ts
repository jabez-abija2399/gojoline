import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { extname, join } from "node:path";
import { expect, test, type Page, type Route } from "@playwright/test";

/*
 * Also the focus and layout fixes from the design review (2026-12-02) that need a live Data API:
 * the booking sheet's width, and where focus goes after an order, a review form and a sign-up.
 *
 * The order and booking pages when the status answer lands after the page has hydrated but before
 * the page's own tracking chunk has arrived (a slow phone: the answer 400 ms late, the chunk 1.2 s
 * late). The early script writes the status into the page (lib/status-paint.ts) while Preact
 * already holds the heading's text: the heading must still follow the page afterwards, here to
 * another order or booking opened from a new link (a hashchange). The template is built as
 * publishing builds it, with the hydration check on, and served at its own address; the Data API
 * is answered here.
 */

const SITE = "https://early-paint.e2e.example";
const API = "https://api.early-paint.e2e.example";
const SITE_ID = "11111111-1111-4111-8111-111111111111";
const TOKEN = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQ";
const TYPES: Record<string, string> = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".woff2": "font/woff2", ".svg": "image/svg+xml", ".webp": "image/webp", ".txt": "text/plain", ".xml": "application/xml" };

const order = (number: string) => ({ number, status: "placed", next: "pay", currency: "ETB", totalMinor: 45000, method: "pickup", txRef: null, lines: [{ name: { en: "Macchiato", am: "ማኪያቶ" }, qty: 2, unitMinor: 6000 }], pay: [{ kind: "telebirr", account: "0911 223 344", holder: { en: "Selam Coffee", am: "ሰላም ቡና" } }] });
const booking = (number: string) => ({ number, status: "requested", service: { name: { en: "Table", am: "ጠረጴዛ" }, durationMin: 60 }, date: "2026-12-05", time: "15:00", endTime: "16:00", people: 2, canCancel: true, cancelledBy: null, cancelHours: 2, expiresAt: "2026-12-04T15:00:00.000Z" });

/** Two weeks of open times, every day with a full row of start times. */
const openTimes = (service: string) => {
  const days = Array.from({ length: 14 }, (_, i) => {
    const d = new Date(Date.now() + (i + 1) * 86_400_000).toISOString().slice(0, 10);
    return { date: d, slots: ["09:00", "09:30", "10:00", "10:30", "11:00", "11:30", "12:00", "14:00", "14:30", "15:00", "15:30", "16:00"].map((t) => ({ t, left: 2 })) };
  });
  return { services: [{ key: service, name: { en: "Table" }, durationMin: 60 }], service, maxPeople: 8, cancelHours: 2, lastDay: days[13]!.date, days };
};

let dist = "";
let work = "";

test.beforeAll(() => {
  const template = join(process.cwd(), "templates", "site");
  work = join(mkdtempSync(join(tmpdir(), "gojo-early-paint-")), "site");
  cpSync(template, work, { recursive: true, filter: (src) => !/[/\\](node_modules|dist|dist-ssr)$/.test(src) });
  symlinkSync(join(template, "node_modules"), join(work, "node_modules"), "dir");
  const site = JSON.parse(readFileSync(join(template, "presets", "cafe.json"), "utf8"));
  site.pages[0].sections.push(
    { type: "booking", heading: { en: "Book a table" }, services: [{ name: { en: "Table" }, duration: 60 }] },
    { type: "reviews", heading: { en: "What our customers say" } },
    { type: "form", id: "news", kind: "contact", heading: { en: "News by email" }, fields: [{ name: "email", type: "email", label: { en: "Your email" }, required: true }], submitLabel: { en: "Sign up" }, successMessage: { en: "Thank you" } },
  );
  writeFileSync(join(work, "src", "site.json"), JSON.stringify(site));
  const env = { ...process.env, GOJO_HYDRATION_CHECK: "1", VITE_DATA_API_URL: API, VITE_SITE_ID: SITE_ID, VITE_SITE_KEY: "early-paint", VITE_SITE_URL: SITE };
  execFileSync("node", ["scripts/vite-builds.mjs"], { cwd: work, env, stdio: "pipe" });
  execFileSync("node", ["scripts/prerender.mjs"], { cwd: work, env, stdio: "pipe" });
  dist = join(work, "dist");
});

test.afterAll(() => {
  if (work) rmSync(join(work, ".."), { recursive: true, force: true });
});

const later = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function serve(page: Page) {
  const problems: string[] = [];
  page.on("console", (m) => m.type() === "error" && /hydrat|Expected a DOM node/i.test(m.text()) && problems.push(m.text()));
  page.on("pageerror", (e) => problems.push(String(e)));
  await page.route(`${SITE}/**`, async (route: Route) => {
    const path = decodeURIComponent(new URL(route.request().url()).pathname);
    const file = join(dist, extname(path) ? path : join(path, "index.html"));
    if (!file.startsWith(dist) || !existsSync(file)) return route.fulfill({ status: 404, body: "" });
    // The page's own tracking chunk arrives late.
    if (/\/assets\/(OrderTrack|MyBooking|ReviewForm)-[\w-]+\.js$/.test(path)) await later(1200);
    return route.fulfill({ status: 200, contentType: TYPES[extname(file)] ?? "application/octet-stream", body: readFileSync(file) });
  });
  const cors = { "access-control-allow-origin": SITE, "access-control-allow-headers": "x-site-key, x-order-token, x-booking-token, content-type", "access-control-allow-methods": "GET, POST, OPTIONS" };
  await page.route(`${API}/**`, async (route: Route) => {
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    const url = new URL(route.request().url());
    const json = (status: number, body: unknown) => route.fulfill({ status, headers: { ...cors, "content-type": "application/json" }, body: JSON.stringify(body) });
    if (route.request().method() === "POST" && url.pathname.endsWith("/orders")) return json(201, { number: "A-0050", token: TOKEN, trackUrl: `${SITE}/track-order#n=A-0050&t=${TOKEN}`, pageUrl: `${SITE}/menu`, currency: "ETB", lines: [] });
    if (route.request().method() === "POST" && url.pathname.endsWith("/forms/news")) return json(200, { confirm: true });
    if (url.pathname.endsWith("/bookings/slots")) return route.fulfill({ status: 200, headers: { ...cors, "content-type": "application/json" }, body: JSON.stringify(openTimes(url.searchParams.get("service") ?? "table")) });
    const m = /\/(orders|bookings)\/([AB]-\d{4})$/.exec(url.pathname);
    if (!m) return route.fulfill({ status: 404, headers: cors, body: "{}" });
    // The status answer comes 400 ms late.
    await later(400);
    return route.fulfill({ status: 200, headers: { ...cors, "content-type": "application/json" }, body: JSON.stringify(m[1] === "orders" ? order(m[2]!) : booking(m[2]!)) });
  });
  return problems;
}

test("the order page's heading follows the page after a late early status, and to another order", async ({ page }) => {
  const problems = await serve(page);
  await page.goto(`${SITE}/track-order/#n=A-0042&t=${TOKEN}`);
  const heading = page.getByRole("heading", { level: 1 });
  await expect(heading).toHaveText("Order A-0042");
  // The page's own chunk has taken over (it adds Copy buttons to the accounts).
  await expect(page.locator(".order-accounts button").first()).toBeVisible({ timeout: 10_000 });
  await expect(heading).toHaveText("Order A-0042");
  await page.evaluate((t) => (location.hash = `n=A-0043&t=${t}`), TOKEN);
  await expect(heading).toHaveText("Order A-0043");
  await expect(page.locator("h1")).toHaveCount(1);
  expect(problems).toEqual([]);
});

test("the booking page's heading follows the page after a late early status, and to another booking", async ({ page }) => {
  const problems = await serve(page);
  await page.goto(`${SITE}/my-booking/#n=B-0042&t=${TOKEN}`);
  const heading = page.getByRole("heading", { level: 1 });
  await expect(heading).toHaveText("Booking B-0042");
  await expect(page.locator(".booking-track-skeleton")).toHaveCount(0, { timeout: 10_000 });
  await expect(heading).toHaveText("Booking B-0042");
  await page.evaluate((t) => (location.hash = `n=B-0043&t=${t}`), TOKEN);
  await expect(heading).toHaveText("Booking B-0043");
  await expect(page.locator("h1")).toHaveCount(1);
  expect(problems).toEqual([]);
});

// The days row scrolls inside the sheet; the sheet itself never does (a fieldset's min-content
// width and its grid's auto column used to stretch it to the whole two weeks: 796 px too wide).
test("the booking sheet never scrolls sideways on a phone or a tablet", async ({ page }) => {
  await serve(page);
  for (const width of [360, 768]) {
    await page.setViewportSize({ width, height: 780 });
    await page.goto(`${SITE}/`);
    await page.getByRole("button", { name: "Choose a time" }).click();
    const sheet = page.locator("dialog[open]");
    await expect(sheet.getByRole("radio").first()).toBeVisible({ timeout: 10_000 });
    const sideways = await sheet.evaluate((d) => {
      d.scrollLeft = 200;
      const form = d.querySelector("form")!;
      return { overflow: d.scrollWidth - d.clientWidth, scrollLeft: d.scrollLeft, form: form.getBoundingClientRect().right - d.getBoundingClientRect().right };
    });
    expect(sideways, `${width} px`).toEqual({ overflow: 0, scrollLeft: 0, form: expect.any(Number) });
    expect(sideways.form, `${width} px: the form stays inside the sheet`).toBeLessThanOrEqual(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  }
});

// Phones get one bar of ways to reach the business: call, a message app when the site has one, and
// directions in the maps app. Its buttons are 44 px targets in a bar about 56 px tall in both
// languages, and it steps aside while the visitor types, so it never covers the field.
test("the phone bar: call and directions, about 56 px tall, out of the way while typing", async ({ page }) => {
  await serve(page);
  await page.setViewportSize({ width: 360, height: 780 });
  const maps = "https://www.google.com/maps/search/?api=1&query=Bole%20Road%2C%20near%20Edna%20Mall%2C%20Addis%20Ababa";
  const bar = page.locator("nav.sticky-actions");
  for (const lang of ["", "am/"]) {
    await page.goto(`${SITE}/${lang}`);
    await expect(bar).toBeVisible();
    // The example Telegram handle is never linked, so this café has no message button.
    const links = bar.getByRole("link");
    await expect(links).toHaveCount(2);
    await expect(links.first()).toHaveAttribute("href", "tel:+251911000000");
    await expect(links.last()).toHaveAttribute("href", maps);
    await expect(links.last()).toHaveAttribute("target", "_blank");
    const sizes = await bar.evaluate((nav) => ({ bar: nav.getBoundingClientRect().height, buttons: [...nav.querySelectorAll("a")].map((a) => a.getBoundingClientRect().height), clipped: [...nav.querySelectorAll("a")].some((a) => a.scrollWidth > a.clientWidth) }));
    expect(sizes.bar, `${lang || "en"}: bar height`).toBeLessThanOrEqual(57);
    for (const h of sizes.buttons) expect(h, `${lang || "en"}: button height`).toBeGreaterThanOrEqual(44);
    expect(sizes.clipped, `${lang || "en"}: no label cut off`).toBe(false);
    // The contact section's address opens the maps app too (the English address, as map apps read it).
    await expect(page.locator("#contact dd a[target=_blank]")).toHaveAttribute("href", maps);
  }
  await page.goto(`${SITE}/`);
  const email = page.getByLabel("Your email");
  await email.focus();
  await expect(bar).toBeHidden();
  // Not back at once: the tap that takes focus away from the field (on "Send") must not land on it.
  expect(await email.evaluate((field) => (field.blur(), getComputedStyle(document.querySelector(".sticky-actions")!).visibility))).toBe("hidden");
  await expect(bar).toBeVisible();
});

const focused = (page: Page) =>
  page.evaluate(() => {
    const e = document.activeElement;
    return e ? `${e.tagName.toLowerCase()}${e.id ? `#${e.id}` : ""}${e.getAttribute("aria-busy") ? "[busy]" : ""}` : "";
  });

test("focus stays on the page: after a placed order's sheet closes, while the review form loads, after Use a different email", async ({ page }) => {
  await serve(page);
  // An order placed, then its sheet closed: the page's heading takes focus (the pill has gone).
  await page.goto(`${SITE}/menu/`);
  await page.getByRole("button", { name: /^Add Macchiato/ }).click();
  await page.getByRole("button", { name: /^View order/ }).click();
  const sheet = page.getByRole("dialog", { name: "Your order" });
  await sheet.getByLabel("Your name").fill("Abebe");
  await sheet.getByLabel("Your phone").fill("0911 22 33 44");
  await sheet.getByRole("button", { name: "Place order" }).click();
  await expect(sheet.getByText("Order placed")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();
  await expect.poll(() => focused(page)).toBe("h1");

  // The review form's script arrives late: the button keeps focus, busy, until the form takes it.
  await page.goto(`${SITE}/`);
  const write = page.getByRole("button", { name: "Write a review" });
  await write.click();
  await expect.poll(() => focused(page)).toBe("button[busy]");
  await expect.poll(() => focused(page), { timeout: 10_000 }).toBe("h3#review-title");
  await expect(write).toHaveCount(0);

  // A sign-up waiting for its email confirmation: "Use a different email" goes back to the email field.
  await page.getByLabel("Your email").fill("abebe@example.com");
  await page.getByRole("button", { name: "Sign up" }).click();
  await page.getByRole("button", { name: "Use a different email" }).click();
  await expect.poll(() => focused(page)).toBe("input#f-news-email");
});
