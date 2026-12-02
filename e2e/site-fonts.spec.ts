import { join } from "node:path";
import { expect, test, type CDPSession, type Page } from "@playwright/test";

/*
 * Generated sites on a device with no Ge'ez font at all, on a slow first visit: the site's Ge'ez
 * font (scripts/ethiopic-font.mjs in the template) must still draw every Ge'ez letter (no empty
 * boxes) without moving the page (CLS ≤ 0.05). The template demos are real published builds.
 */
test.use({ launchOptions: { env: { ...process.env, FONTCONFIG_FILE: join(process.cwd(), "e2e", "fixtures", "fonts-noethiopic.conf") } } });

const GEEZ = /[ሀ-፿]/g;

/** Ge'ez letters the element shows and how many of its glyphs came from a web font (CDP: the fonts Chrome actually used). */
async function drawn(page: Page, cdp: CDPSession, selector: string) {
  const text = (await page.locator(selector).first().textContent()) ?? "";
  const { root } = await cdp.send("DOM.getDocument", { depth: -1 });
  const { nodeId } = await cdp.send("DOM.querySelector", { nodeId: root.nodeId, selector });
  const { fonts } = await cdp.send("CSS.getPlatformFontsForNode", { nodeId });
  return { letters: (text.match(GEEZ) ?? []).length, web: fonts.filter((f) => f.isCustomFont).reduce((n, f) => n + f.glyphCount, 0), fonts };
}

async function open(page: Page, path: string, slow = false) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Network.enable");
  await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
  // A slow first visit: the preloaded font can miss the first paint, so the fallbacks matter.
  if (slow) await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 400, downloadThroughput: (1.4 * 1024 * 1024) / 8, uploadThroughput: (675 * 1024) / 8 });
  await page.addInitScript(() => {
    (window as unknown as { __cls: number }).__cls = 0;
    new PerformanceObserver((l) => l.getEntries().forEach((e) => {
      const s = e as PerformanceEntry & { value: number; hadRecentInput: boolean };
      if (s.hadRecentInput) return;
      (window as unknown as { __cls: number }).__cls += s.value;
      const w = window as unknown as { __shifts?: string[] };
      (w.__shifts ??= []).push(`${s.value.toFixed(3)}@${Math.round(s.startTime)}:${((s as unknown as { sources?: { node?: Node }[] }).sources ?? []).map((x) => (x.node as Element | undefined)?.className ?? x.node?.nodeName).join("|")}`);
    })).observe({ type: "layout-shift", buffered: true });
  });
  await page.goto(path, { waitUntil: "load" });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(2000);
  await cdp.send("DOM.enable");
  await cdp.send("CSS.enable");
  return cdp;
}

const cls = (page: Page) => page.evaluate(() => (window as unknown as { __cls: number }).__cls);
const shifts = (page: Page) => page.evaluate(() => JSON.stringify((window as unknown as { __shifts?: string[] }).__shifts ?? []));

async function everyLetterFromTheWebFont(page: Page, cdp: CDPSession) {
  for (const selector of ["h1", "main p", "header nav a, header a"]) {
    const d = await drawn(page, cdp, selector);
    expect(d.letters, selector).toBeGreaterThan(0);
    // Every Ge'ez letter came from the web font (a box from a Latin font would count as that font's glyph).
    expect(d.web, `${selector}: ${JSON.stringify(d.fonts)}`).toBeGreaterThanOrEqual(d.letters);
  }
}

test("Amharic pages draw every Ge'ez letter with the site's font on a device with no Ge'ez font, without moving", async ({ page }) => {
  const cdp = await open(page, "/demo/cafe/am/");
  await everyLetterFromTheWebFont(page, cdp);
  expect(await cls(page), await shifts(page)).toBeLessThanOrEqual(0.05);
});

test("on a slow first visit too, a device with no Ge'ez font ends up with every letter drawn, never boxes", async ({ page }) => {
  // When the font arrives after the first paint, such a device swaps from boxes to letters once
  // (one layout shift; phones have their own Ge'ez font and never do: docs/DECISIONS.md).
  const cdp = await open(page, "/demo/cafe/am/", true);
  await everyLetterFromTheWebFont(page, cdp);
});

test("the language switch on English pages draws አማርኛ with the site's font, not boxes", async ({ page, isMobile }) => {
  test.skip(isMobile, "On phones the switch is inside the closed menu (not drawn until opened).");
  const cdp = await open(page, "/demo/cafe/", true);
  const link = page.locator('a:has-text("አማርኛ"):visible').first();
  await expect(link).toBeAttached();
  await link.evaluate((el) => el.setAttribute("data-probe", ""));
  const d = await drawn(page, cdp, "[data-probe]");
  expect(d.letters).toBeGreaterThan(0);
  expect(d.web, JSON.stringify(d.fonts)).toBeGreaterThanOrEqual(d.letters);
  expect(await cls(page), await shifts(page)).toBeLessThanOrEqual(0.05);
});
