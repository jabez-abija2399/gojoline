import { expect, test } from "@playwright/test";
import { buildFirst, expectNoHorizontalScroll, expectNoSeriousA11yIssues, signIn } from "./helpers";


/** The hero's trade chips (a scrolling row on phones). */
const chip = (page: import("@playwright/test").Page, label: string) => page.getByRole("group", { name: "Gojoline for" }).getByRole("button", { name: label, exact: true });
async function pickBusiness(page: import("@playwright/test").Page, label: string) {
  await chip(page, label).click();
}
async function expectPicked(page: import("@playwright/test").Page, label: string) {
  await expect(chip(page, label)).toHaveAttribute("aria-pressed", "true");
}

test.describe("landing page", () => {
  test("redirects / to a language and remembers the choice", async ({ page }) => {
    await page.goto("/");
    await expect(page).toHaveURL(/\/en$/);
    // Phones keep the language link in the menu, so the logo keeps its size.
    if (test.info().project.name === "mobile") await page.locator("summary", { hasText: "Menu" }).click();
    await page.getByRole("banner").getByRole("link", { name: "አማርኛ" }).filter({ visible: true }).click();
    await expect(page).toHaveURL(/\/am$/);
    await expect(page.locator("html")).toHaveAttribute("lang", "am");
    await page.goto("/");
    await expect(page).toHaveURL(/\/am$/);
  });

  test("Amharic visitors get Amharic by default", async ({ browser }) => {
    const context = await browser.newContext({ locale: "am-ET" });
    const page = await context.newPage();
    await page.goto("/");
    await expect(page).toHaveURL(/\/am$/);
    await expect(page.getByRole("heading", { level: 1 })).toContainText("ጎጆዎን");
    await context.close();
  });

  for (const lang of ["en", "am"] as const) {
    test(`${lang}: accessible, no horizontal scroll, security headers`, async ({ page }) => {
      const response = await page.goto(`/${lang}`);
      const headers = response!.headers();
      expect(headers["content-security-policy"]).toContain("frame-ancestors 'none'");
      expect(headers["content-security-policy"]).toMatch(/script-src 'self' 'nonce-/);
      expect(headers["x-content-type-options"]).toBe("nosniff");
      expect(headers["strict-transport-security"]).toContain("max-age=");
      await expect(page.locator("html")).toHaveAttribute("lang", lang);
      await expectNoHorizontalScroll(page);
      await expectNoSeriousA11yIssues(page);
    });
  }

  test("hero: pick a business; FAQ opens; the menu leads to Templates and Prices; Start free goes to sign-in", async ({ page }) => {
    await page.goto("/en");
    await pickBusiness(page, "Clinic");
    await expectPicked(page, "Clinic");
    // The description is filled in for editing.
    await expect(page.getByRole("textbox", { name: "Describe your website" })).toHaveValue(/A family clinic in Megenagna/);
    // Features: picking one shows its description; the one before closes.
    const birr = page.getByRole("button", { name: "Pay in Birr", exact: true });
    await birr.click();
    await expect(birr).toHaveAttribute("aria-expanded", "true");
    await expect(page.getByText("Start free. Pay by Telebirr or bank transfer, no foreign card needed.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Amharic and English", exact: true })).toHaveAttribute("aria-expanded", "false");
    const question = page.getByText("How do I pay?");
    await question.click();
    await expect(page.getByText(/send the transaction number/i)).toBeVisible();
    // Templates and prices have their own pages, reached from the menu (behind "Menu" on phones).
    const openMenu = async () => {
      if (test.info().project.name === "mobile") await page.locator("summary", { hasText: "Menu" }).click();
    };
    await openMenu();
    await page.getByRole("navigation", { name: "Main" }).filter({ visible: true }).getByRole("link", { name: "Templates" }).click();
    await expect(page).toHaveURL(/\/en\/templates$/);
    await expect(page.getByRole("heading", { level: 1, name: "Start from a real site" })).toBeVisible();
    await expect(page.getByRole("list", { name: "Example sites" }).getByRole("listitem")).toHaveCount(12);
    await expectNoSeriousA11yIssues(page);
    await expectNoHorizontalScroll(page);
    await openMenu();
    await page.getByRole("navigation", { name: "Main" }).filter({ visible: true }).getByRole("link", { name: "Prices" }).click();
    await expect(page).toHaveURL(/\/en\/pricing$/);
    await expect(page.getByRole("heading", { level: 1, name: "Simple prices in Birr" })).toBeVisible();
    await expect(page.getByText("How do I pay?")).toBeVisible();
    await expectNoSeriousA11yIssues(page);
    await expectNoHorizontalScroll(page);
    await page.getByRole("link", { name: "Start free" }).first().click();
    await expect(page).toHaveURL(/\/en\/sign-in/);
  });

  test("describe a business on the landing page, sign in, and the site builds itself", async ({ page }) => {
    await page.goto("/en");
    // The script-light home page (no React): its script hands the description to the builder.
    await expect(page.locator("html")).toHaveAttribute("data-lite", "");
    await page.getByRole("textbox", { name: "Describe your website" }).fill("Kaldi Books in Piassa");
    await page.getByRole("group", { name: "Site language" }).getByText("Both").click();
    // The hero's button (the closing band has its own box and button too).
    await page.getByRole("button", { name: "Build my site" }).first().click();
    await expect(page).toHaveURL(/\/en\/sign-in\?next=/);
    let sent: unknown = null;
    page.on("request", (r) => {
      if (r.url().endsWith("/messages") && r.method() === "POST") sent = r.postDataJSON();
    });
    const contact = `landing-${Date.now()}-${test.info().project.name}@example.com`;
    await page.getByLabel("Phone or email").fill(contact);
    await page.getByRole("button", { name: "Send me a code" }).click();
    const code = page.getByLabel("6-digit code");
    await expect(code).toBeVisible();
    const res = await page.request.get(`/api/test/otp?to=${encodeURIComponent(contact)}`);
    await code.fill(((await res.json()) as { code: string }).code);
    await page.getByRole("button", { name: "Continue" }).click();
    // The new site opens with the description's details to check, then builds from it.
    await expect(page).toHaveURL(/\/en\/build\/[0-9a-f-]{36}(\?setup=1)?$/);
    await buildFirst(page);
    await expect(page.getByText("Saved as version 1").first()).toBeVisible();
    expect(sent).toMatchObject({ text: "Kaldi Books in Piassa", languages: ["en", "am"] });
  });

  test("Start from this: the picked real site opens after sign-in; typed words are never replaced", async ({ page }) => {
    await page.goto("/en");
    // The showcase opens on the café; picking another never overwrites what the visitor wrote.
    await expectPicked(page, "Café");
    const box = page.getByRole("textbox", { name: "Describe your website" });
    await box.fill("My own words");
    await pickBusiness(page, "Hotel");
    await expect(box).toHaveValue("My own words");
    await expectPicked(page, "Hotel");
    await expect(page.getByRole("img", { name: "Example: the site Gojoline makes for Tana Shore Lodge" })).toBeVisible();

    await page.getByRole("link", { name: "See all 32 templates" }).click();
    await expect(page).toHaveURL(/\/en\/templates\?all=1$/);
    await expect(page.getByRole("list", { name: "Example sites" }).getByRole("listitem")).toHaveCount(32);
    await page.getByRole("list", { name: "Example sites" }).getByRole("link", { name: "Clinic", exact: true }).click();
    // Every section of the template first, then the choice.
    await expect(page).toHaveURL(/\/en\/templates\/clinic$/);
    await expect(page.getByRole("heading", { level: 1, name: "Clinic" })).toBeVisible();
    await page.getByRole("link", { name: "Use this template" }).filter({ visible: true }).click();
    await expect(page).toHaveURL(/\/en\/sign-in\?next=/);
    const contact = `preset-${Date.now()}-${test.info().project.name}@example.com`;
    await page.getByLabel("Phone or email").fill(contact);
    await page.getByRole("button", { name: "Send me a code" }).click();
    const code = page.getByLabel("6-digit code");
    await expect(code).toBeVisible();
    const res = await page.request.get(`/api/test/otp?to=${encodeURIComponent(contact)}`);
    await code.fill(((await res.json()) as { code: string }).code);
    await page.getByRole("button", { name: "Continue" }).click();
    // The clinic template opens as the new account's first site.
    await expect(page).toHaveURL(/\/en\/build\/[0-9a-f-]{36}(\?setup=1)?$/);
    await expect(page.getByText("Your Clinic site is ready").first()).toBeAttached();
  });

  test("waitlist: shows errors, then success", async ({ page }) => {
    await page.goto("/en/waitlist");
    const form = page.locator("#waitlist");
    await form.getByLabel("Your name").fill("Abebe");
    await form.getByLabel("Phone or email").fill("12345");
    await form.getByRole("button", { name: "Join the waitlist" }).click();
    await expect(form.getByText("Please enter a valid Ethiopian phone number")).toBeVisible();
    await expect(form.getByLabel("Your name")).toHaveValue("Abebe");
    await expectNoSeriousA11yIssues(page);

    await form.getByLabel("Phone or email").fill("0911 234 567");
    await form.getByRole("button", { name: "Join the waitlist" }).click();
    await expect(form.getByRole("status")).toContainText("You're on the list");
  });

  test("waitlist works in Amharic", async ({ page }) => {
    await page.goto("/am/waitlist");
    const form = page.locator("#waitlist");
    await form.getByLabel("ስምዎ").fill("ሰላም");
    await form.getByLabel("ስልክ ወይም ኢሜይል").fill("selam@example.com");
    await form.getByRole("button", { name: "የመጠባበቂያ ዝርዝሩን ይቀላቀሉ" }).click();
    await expect(form.getByRole("status")).toContainText("ተመዝግበዋል");
  });

  test("serves icons, manifest and social image", async ({ request }) => {
    for (const path of ["/favicon.ico", "/icon.svg", "/apple-icon.png", "/manifest.webmanifest", "/brand/og-image.png", "/robots.txt", "/sitemap.xml"]) {
      const res = await request.get(path);
      expect(res.status(), path).toBe(200);
    }
  });
});

test("waitlist moves focus to the first problem, then to the success message", async ({ page }) => {
  await page.goto("/en/waitlist");
  const form = page.locator("#waitlist");
  await form.getByLabel("Your name").fill("Abebe");
  await form.getByLabel("Phone or email").fill("nope");
  await form.getByRole("button", { name: "Join the waitlist" }).click();
  await expect(form.getByLabel("Phone or email")).toBeFocused();
  await form.getByLabel("Phone or email").fill("abebe@example.com");
  await form.getByRole("button", { name: "Join the waitlist" }).click();
  await expect(form.getByRole("status")).toBeFocused();
});

test("signed in: every way in leads to Your sites, never to the sign-in page", async ({ page }, info) => {
  await signIn(page);
  await page.goto("/en");
  const header = page.getByRole("banner");
  if (info.project.name === "mobile") await header.locator("summary").click();
  const toSites = header.getByRole("link", { name: "Your sites" }).filter({ visible: true });
  // One way in, not two links to the same page.
  await expect(toSites).toHaveCount(1);
  await expect(toSites).toHaveAttribute("href", "/en/build");
  await expect(header.getByRole("link", { name: "Sign in" }).filter({ visible: true })).toHaveCount(0);
  // The closing band's box leads to Your sites too.
  await expect(page.locator("form[data-final-start]")).toHaveAttribute("action", "/en/build");
  await expect(page.locator('a[href*="/sign-in"]')).toHaveCount(0);

  // The description typed on the landing page goes straight to "Your sites": a new account
  // (no sites yet) starts building it at once, with no sign-in page in between.
  await page.locator("#hero-prompt").fill("Kaldi Books in Piassa");
  await page.locator("#hero-prompt").press("Control+Enter");
  await expect(page).toHaveURL(/\/en\/build\/[0-9a-f-]{36}(\?setup=1)?$/);
  await expect(page.getByRole("log", { name: "Chat" }).getByText("Kaldi Books in Piassa")).toBeVisible();

  await page.goto("/en/pricing");
  await expect(page.locator('a[href*="/sign-in"]')).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Choose Starter" })).toHaveAttribute("href", /^\/en\/billing\?product=starter_/);
  await page.goto("/en/templates");
  await expect(page.locator('a[href*="/sign-in"]')).toHaveCount(0);
  await expectNoSeriousA11yIssues(page);
});

test("signed out: the landing page offers sign-in and a free start", async ({ page }) => {
  await page.goto("/en/pricing");
  await expect(page.getByRole("link", { name: "Start free" }).first()).toHaveAttribute("href", /\/en\/sign-in/);
});

test("dark mode: the switch turns it on, it stays after a reload, and the page is still accessible", async ({ page, isMobile }) => {
  await page.goto("/am");
  if (isMobile) await page.getByRole("banner").locator("summary").click();
  const toggle = page.getByRole("button", { name: "ጨለማ ገጽታ" });
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  await toggle.click();
  await expect(page.locator("body")).toHaveAttribute("data-gojo-theme", "dark");
  await page.reload();
  await expect(page.locator("body")).toHaveAttribute("data-gojo-theme", "dark");
  // The page turns dark; the ink bands (How it works, the closing band, the footer) stay dark too.
  await expect(page.locator("body")).toHaveCSS("background-color", "rgb(18, 17, 16)");
  await expect(page.locator("footer")).toHaveCSS("background-color", "rgb(18, 18, 18)");
  await expectNoHorizontalScroll(page);
  await expectNoSeriousA11yIssues(page);
});

test("hero: nothing moves by itself; a chip fills the empty box and shows that site; one coral button on the first screen", async ({ page }) => {
  await page.goto("/en");
  await expectPicked(page, "Café");
  const figure = page.getByRole("img", { name: /^Example: the site Gojoline makes for / });
  await expect(figure).toBeVisible();
  // Still: no autoplay, so the first business stays until the visitor picks another.
  await page.waitForTimeout(3000);
  await expectPicked(page, "Café");
  // The empty box shows the example with its key words underlined; a chip fills it in.
  await pickBusiness(page, "Shop");
  await expectPicked(page, "Shop");
  await expect(page.locator("#hero-prompt")).toHaveValue(/habesha kemis/);
  await expect(page.locator("[data-stage-mock]:not([hidden])")).toHaveCount(1);
  // The brand rule: one coral action on the first screen (the box's "Build my site").
  const coral = await page.getByRole("button", { name: "Build my site" }).first().evaluate((b) => getComputedStyle(b).backgroundColor);
  const onScreen = await page.evaluate((bg) => {
    const visible = (el: Element) => {
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && r.top < innerHeight && r.bottom > 0 && getComputedStyle(el).visibility !== "hidden";
    };
    return [...document.querySelectorAll("a, button")].filter((el) => visible(el) && getComputedStyle(el).backgroundColor === bg).length;
  }, coral);
  expect(onScreen).toBe(1);
  await expectNoSeriousA11yIssues(page);
  await expectNoHorizontalScroll(page);
});

test("phones: a bottom button brings the box back once it has scrolled away, and steps aside for the closing band", async ({ page }, info) => {
  test.skip(info.project.name !== "mobile", "phones only (the box stays in reach on large screens)");
  await page.goto("/am");
  const bottom = page.locator("[data-sticky-start]");
  await expect(bottom).toBeHidden();
  await page.locator("#examples").scrollIntoViewIfNeeded();
  await expect(bottom).toBeVisible();
  await expect(bottom).toHaveText("ድረ-ገጼን ሥራልኝ");
  await bottom.click();
  await expect(page.locator("#hero-prompt")).toBeFocused();
  await expect(bottom).toBeHidden();
  await page.locator("#final-title").scrollIntoViewIfNeeded();
  await expect(bottom).toBeHidden();
  await expectNoSeriousA11yIssues(page);
});

test("examples: real sites marked as examples, and the measured numbers in plain words", async ({ page }) => {
  await page.goto("/en");
  const list = page.getByRole("list", { name: "Example sites" });
  await list.scrollIntoViewIfNeeded();
  await expect(list.getByRole("listitem")).toHaveCount(6);
  for (const item of await list.getByRole("listitem").all()) await expect(item).toContainText("Example");
  const numbers = page.getByRole("list", { name: "Gojoline in numbers" });
  await expect(numbers).toContainText("30 of 30");
  await expect(numbers).toContainText("About 1 min");
  // Prices at today's rate, and the way to the full comparison (not a second coral button).
  await expect(page.getByRole("link", { name: "See all prices and what's included" })).toHaveAttribute("href", "/en/pricing");
  await expectNoSeriousA11yIssues(page);
  await list.getByRole("link", { name: /Clinic/ }).click();
  await expect(page).toHaveURL(/\/en\/templates\/clinic$/);
});

test("hero: ten trades (phones swipe through all; larger screens show five, More examples the rest); each fills the empty box", async ({ page }, info) => {
  await page.goto("/en");
  const chips = page.getByRole("group", { name: "Gojoline for" });
  const more = chips.getByRole("button", { name: "More examples" });
  if (info.project.name === "mobile") {
    // One swipe row with every trade; no extra button off the edge.
    await expect(more).toBeHidden();
    await chip(page, "Garage").scrollIntoViewIfNeeded();
  } else {
    await expect(chip(page, "Salon")).toBeHidden();
    await more.click();
    await expect(chip(page, "Café")).toBeHidden();
    await expect(page.locator("[data-stage-status]")).toHaveText("Now showing: Salon, School, Garage, Bakery, Pharmacy.");
  }
  await pickBusiness(page, "Garage");
  await expectPicked(page, "Garage");
  await expect(page.locator("#hero-prompt")).toHaveValue(/car garage in Kality/);
  await expect(page.locator("[data-stage-mock]:not([hidden])")).toHaveCount(1);
  if (info.project.name !== "mobile") {
    // Round again: back to the first five.
    await more.click();
    await expect(chip(page, "Café")).toBeVisible();
  }
  await expectNoSeriousA11yIssues(page);
});

test("closing band: its own box hands the description to sign-in like the hero's", async ({ page }) => {
  await page.goto("/am");
  const box = page.getByRole("textbox", { name: "ምን ይገነባሉ?" });
  await box.scrollIntoViewIfNeeded();
  await box.fill("በአዳማ ያለ የመኪና ኪራይ");
  await page.locator("form[data-final-start]").getByRole("button", { name: "ድረ-ገጼን ሥራልኝ" }).click();
  await expect(page).toHaveURL(/\/am\/sign-in\?next=%2Fam%2Fbuild|\/am\/sign-in\?next=\/am\/build/);
  const saved = await page.evaluate(() => Object.values({ ...sessionStorage }).join(" "));
  expect(saved).toContain("በአዳማ ያለ የመኪና ኪራይ");
});
