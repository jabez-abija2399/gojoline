import { expect, test } from "@playwright/test";
import { expectNoHorizontalScroll, expectNoSeriousA11yIssues, signIn } from "./helpers";

test("start from an industry template in Amharic: a ready site, no AI needed", async ({ page }) => {
  await signIn(page, { lang: "am" });
  // With no sites yet, the templates are what the page shows under the start box.
  await expect(page.getByRole("tab", { name: "አብነቶች" })).toHaveAttribute("aria-selected", "true");
  await expectNoHorizontalScroll(page);
  await expectNoSeriousA11yIssues(page);
  await page.getByRole("button", { name: "ይጠቀሙ: ሆቴል ወይም የእንግዳ ማረፊያ" }).click();
  await expect(page).toHaveURL(/\/am\/build\/[0-9a-f-]{36}(\?setup=1)?$/);
  // The chat says it's a ready example to personalise; publishing waits for real details.
  await expect(page.getByText("ድረ-ገጽዎ ዝግጁ ነው").first()).toBeAttached();
  await page.getByRole("button", { name: "ያትሙ", exact: true }).click();
  const address = page.getByLabel("የድረ-ገጽዎ አድራሻ");
  await expect(address).toHaveValue(/\w/);
  await address.fill(`tana-${test.info().project.name}-${Date.now().toString(36)}`);
  await page.getByRole("button", { name: "አሁን ያትሙ" }).click();
  await expect(page.getByRole("dialog").getByRole("alert")).toContainText("የምሳሌ መረጃዎች");
  await page.keyboard.press("Escape");
  await page.goto("/am/build");
  // "New site" until the owner gives the real name: not the template's, not the example's made-up name.
  await expect(page.getByRole("main").getByRole("link", { name: "አዲስ ድረ-ገጽ", exact: true }).first()).toBeVisible();
});

test("a template's preview runs the real site and lists every page and section before it is picked", async ({ page }) => {
  await page.goto("/en/templates/hotel");
  await expect(page.getByRole("heading", { level: 1, name: "Hotel or guest house" })).toBeVisible();
  await expect(page.getByText("Example: Tana Shore Lodge")).toBeVisible();
  await expectNoHorizontalScroll(page);
  await expectNoSeriousA11yIssues(page);
  // Each section is named: what it is and its own title.
  await expect(page.getByRole("button", { name: /Rooms and suites/ })).toBeVisible();
  // The preview is the real site, running: its own headline and menu are inside the frame.
  const live = page.frameLocator('iframe[title="Tana Shore Lodge, live"]');
  await expect(live.getByRole("heading", { level: 1 })).toContainText("Rest where the lake begins");
  await expect(live.getByRole("link", { name: "Rooms" }).first()).toBeAttached();
  // Other pages of the template, and the phone layout.
  await page.getByRole("button", { name: "Dining" }).click();
  await expect(page.getByRole("button", { name: "Dining" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("button", { name: /Fresh from the lake, cooked at home/ })).toBeVisible();
  await page.getByRole("button", { name: "Phone" }).click();
  await expect(page.getByRole("button", { name: "Phone" })).toHaveAttribute("aria-pressed", "true");
  await expectNoHorizontalScroll(page);

  // Signed in, "Use this template" opens it as a new site straight away.
  await signIn(page);
  await page.goto("/en/templates/hotel");
  await page.getByRole("button", { name: "Use this template" }).filter({ visible: true }).click();
  await expect(page).toHaveURL(/\/en\/build\/[0-9a-f-]{36}(\?setup=1)?$/);
  await expect(page.getByText("Your Hotel or guest house site is ready").first()).toBeAttached();
});

test("a live demo is served with the site's own strict headers and can't be framed by others", async ({ request }) => {
  const res = await request.get("/demo/hotel");
  expect(res.status()).toBe(200);
  expect(res.headers()["x-frame-options"]).toBe("SAMEORIGIN");
  expect(res.headers()["content-security-policy"]).toContain("frame-ancestors 'self'");
  expect(res.headers()["content-security-policy"]).toContain("script-src 'self';");
  expect(res.headers()["x-robots-tag"]).toContain("noindex");
  expect(await res.text()).toContain("Rest where the lake begins");
  expect((await request.get("/demo/hotel/am/rooms")).status()).toBe(200);
});

test("the templates page: twelve common trades first, search and filters narrow the list, and a card opens the full preview", async ({ page }) => {
  await page.goto("/en/templates");
  const list = page.getByRole("list", { name: "Example sites" });
  // First the twelve everyday trades, then "Show all".
  await expect(list.getByRole("listitem")).toHaveCount(12);
  await expect(page.getByRole("heading", { level: 2, name: "Common businesses (12 of 32)" })).toBeVisible();
  await expect(list.getByRole("listitem").first()).toContainText("Also good for: Restaurants, Juice bars");
  // No chip claims "All" while only the common twelve show; "All" means all of them.
  await expect(page.getByRole("navigation", { name: "Category" }).getByRole("link", { name: "All", exact: true })).toHaveAttribute("href", "/en/templates?all=1");
  await expect(page.getByRole("navigation", { name: "Category" }).locator("[aria-current=page]")).toHaveCount(0);
  await expectNoHorizontalScroll(page);
  await expectNoSeriousA11yIssues(page);
  await page.getByRole("link", { name: "Show all 32 templates" }).click();
  await expect(page).toHaveURL(/\/en\/templates\?all=1$/);
  await expect(list.getByRole("listitem")).toHaveCount(32);
  // The link went away with the first view: the keyboard lands on the full list's heading.
  await expect(page.getByRole("heading", { level: 2, name: "All templates (32)" })).toBeFocused();
  await page.getByRole("searchbox", { name: "Search templates" }).fill("prayer");
  await expect(list.getByRole("listitem")).toHaveCount(1);
  await expect(page.getByText("1 result")).toBeVisible();
  await page.getByRole("searchbox", { name: "Search templates" }).fill("");
  // Categories are plain links, always in view.
  await page.getByRole("navigation", { name: "Category" }).getByRole("link", { name: "Health and beauty" }).click();
  await expect(page).toHaveURL(/\/en\/templates\?category=health$/);
  await expect(list.getByRole("listitem")).toHaveCount(4);
  // Back and Forward follow the address.
  await page.goBack();
  await expect(list.getByRole("listitem")).toHaveCount(32);
  await page.goForward();
  await expect(page.getByRole("navigation", { name: "Category" }).getByRole("link", { name: "Health and beauty" })).toHaveAttribute("aria-current", "page");
  await expect(list.getByRole("listitem")).toHaveCount(4);
  // Other filters sit behind a button on phones.
  const filters = page.getByRole("button", { name: "Filters", exact: true });
  if (await filters.isVisible()) await filters.click();
  await page.getByRole("checkbox", { name: "Team or staff" }).check();
  await expect(page.getByRole("heading", { name: /Health and beauty/ })).toBeVisible();
  await page.getByRole("button", { name: "Clear filters" }).first().click();
  await expect(page).toHaveURL(/\/en\/templates$/);
  await expect(list.getByRole("listitem")).toHaveCount(12);
  await list.getByRole("link", { name: "Salon or barber", exact: true }).click();
  await expect(page).toHaveURL(/\/en\/templates\/salon$/);
});

test("a card's Use this goes to sign-in and remembers the template; the own-words box keeps the description", async ({ page }) => {
  await page.goto("/en/templates");
  const list = page.getByRole("list", { name: "Example sites" });
  await expect(list.getByRole("link", { name: "Preview: Hotel or guest house" })).toHaveAttribute("href", "/en/templates/hotel");
  await list.getByRole("link", { name: "Use this: Hotel or guest house" }).click();
  await expect(page).toHaveURL(/\/en\/sign-in\?next=\/en\/build$/);
  expect(await page.evaluate(() => sessionStorage.getItem("gojoline:preset"))).toContain('"hotel"');

  await page.goto("/am/templates");
  const own = page.getByRole("region", { name: "ንግድዎን እዚህ አላገኙትም?" });
  await own.getByRole("textbox", { name: "ስለ ድረ-ገጽዎ ይጻፉ" }).fill("በመርካቶ የልብስ ስፌት ቤት አለኝ");
  await own.getByRole("button", { name: "ድረ-ገጼን ሥራልኝ" }).click();
  await expect(page).toHaveURL(/\/am\/sign-in\?next=\/am\/build$/);
  expect(await page.evaluate(() => JSON.stringify(sessionStorage))).toContain("የልብስ ስፌት");
});

test.describe("templates without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("category chips are links that filter on the server", async ({ page }) => {
    await page.goto("/en/templates?category=faith");
    const chips = page.getByRole("navigation", { name: "Category" });
    await expect(chips.getByRole("link", { name: "Faith and community" })).toHaveAttribute("aria-current", "page");
    await expect(page.getByRole("heading", { level: 2, name: /Faith and community/ })).toBeVisible();
    const list = page.getByRole("list", { name: "Example sites" });
    await expect(list.getByRole("listitem")).toHaveCount(4);
    // Each card says its category and style.
    await expect(list.getByRole("listitem").filter({ hasText: "Mosque" })).toContainText("Faith and community · ");
    // An unknown category shows the first view; "Show all" is a plain link too.
    await page.goto("/en/templates?category=nope");
    await expect(page.getByRole("list", { name: "Example sites" }).getByRole("listitem")).toHaveCount(12);
    await page.getByRole("link", { name: "Show all 32 templates" }).click();
    await expect(page.getByRole("list", { name: "Example sites" }).getByRole("listitem")).toHaveCount(32);
  });
});

test("the gallery in Amharic: category chips, accessible, no sideways scroll", async ({ page }) => {
  await page.goto("/am/templates?category=food");
  const chips = page.getByRole("navigation", { name: "ምድብ" });
  await expect(chips.getByRole("link", { name: "ምግብና መጠጥ" })).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("list", { name: "የምሳሌ ድረ-ገጾች" }).getByRole("listitem")).toHaveCount(3);
  await expectNoHorizontalScroll(page);
  await expectNoSeriousA11yIssues(page);
});

const CAFE = {
  en: { crumbs: "Where you are", templates: "Templates", category: "Food and drink", current: "Café or restaurant", name: "Bole Buna House", example: "Example: Bole Buna House", who: "Juice bars", whoTitle: "Designed for", chips: "What's included", chip: "Menu with prices", chip2: "English and Amharic", use: "Use this template", address: "Example address", phone: "Phone", computer: "Computer", siteLanguage: "Site language", notePhone: "Example site, as it looks on a phone", noteComputer: "Example site, as it looks on a computer" },
  am: { crumbs: "ያሉበት ቦታ", templates: "አብነቶች", category: "ምግብና መጠጥ", current: "ካፌ ወይም ምግብ ቤት", name: "ቦሌ ቡና ቤት", example: "ምሳሌ፦ ቦሌ ቡና ቤት", who: "ጭማቂ ቤቶች", whoTitle: "የሚስማማቸው", chips: "ምን ምን አለው", chip: "ምናሌ ከዋጋ ጋር", chip2: "እንግሊዝኛና አማርኛ", use: "ይህን አብነት ይጠቀሙ", address: "የምሳሌ አድራሻ", phone: "ስልክ", computer: "ኮምፒውተር", siteLanguage: "የድረ-ገጹ ቋንቋ", notePhone: "የምሳሌ ድረ-ገጽ፣ በስልክ እንደሚታየው", noteComputer: "የምሳሌ ድረ-ገጽ፣ በኮምፒውተር እንደሚታየው" },
};

for (const lang of ["en", "am"] as const) {
  test(`the café template in ${lang}: breadcrumb, who it suits, highlights, framed preview, one button`, async ({ page }) => {
    const copy = CAFE[lang];
    await page.goto(`/${lang}/templates/cafe`);
    // The heading is the kind of business, the same words as the breadcrumb; the sample's name is a line under it.
    await expect(page.getByRole("heading", { level: 1, name: copy.current })).toBeVisible();
    await expect(page.getByText(copy.example)).toBeVisible();
    // Search engines get the description in the page's language.
    const description = await page.locator('meta[name="description"]').getAttribute("content");
    expect(description).toContain(lang === "en" ? ". Designed for: " : "። የሚስማማቸው፦ ");

    // Breadcrumb: Templates › Category › Template.
    const crumbs = page.getByRole("navigation", { name: copy.crumbs });
    await expect(crumbs.getByRole("listitem")).toHaveCount(3);
    await expect(crumbs.getByRole("link", { name: copy.templates })).toHaveAttribute("href", `/${lang}/templates`);
    await expect(crumbs.getByRole("link", { name: copy.category })).toHaveAttribute("href", `/${lang}/templates?category=food`);
    await expect(crumbs.locator("[aria-current=page]")).toHaveText(copy.current);

    // Who it suits and what it has, from the template's data.
    await expect(page.getByRole("region", { name: copy.whoTitle }).getByRole("listitem").filter({ hasText: copy.who })).toBeVisible();
    const chips = page.getByRole("region", { name: copy.chips }).getByRole("listitem");
    await expect(chips.filter({ hasText: copy.chip })).toBeVisible();
    await expect(chips.filter({ hasText: copy.chip2 })).toBeVisible();
    expect(await chips.count()).toBeGreaterThanOrEqual(4);
    // No database in e2e: no usage count, never a made-up one.
    await expect(page.getByText(/Used by|ተጠቅመውበታል/)).toHaveCount(0);

    // The preview sits in a frame with the address the site would get.
    const wide = (page.viewportSize()?.width ?? 0) >= 1024;
    const frame = page.locator(`[data-frame=${wide ? "browser" : "phone"}]`);
    await expect(frame).toBeVisible();
    await expect(frame.getByText(/bole-buna-house/)).toBeVisible();
    await expect(frame.getByText(copy.address)).toBeAttached();
    // Said plainly under the device: an example, on a phone or a computer.
    await expect(page.locator("[data-example-note]").filter({ visible: true })).toHaveText(wide ? copy.noteComputer : copy.notePhone);
    // Phones get 44 px buttons in both switches.
    if (!wide) for (const b of await page.locator("[role=group] button[aria-pressed]").filter({ visible: true }).all()) expect((await b.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
    // The same example in the other language: the site's own switch, the visitor's language first.
    const languages = page.getByRole("group", { name: copy.siteLanguage });
    await expect(languages.getByRole("button", { name: lang === "en" ? "English" : "አማርኛ" })).toHaveAttribute("aria-pressed", "true");
    await expect(frame.locator("iframe")).toHaveAttribute("src", lang === "en" ? "/demo/cafe" : "/demo/cafe/am");
    await languages.getByRole("button", { name: lang === "en" ? "አማርኛ" : "English" }).click();
    await expect(frame.locator("iframe")).toHaveAttribute("src", lang === "en" ? "/demo/cafe/am" : "/demo/cafe");
    await expect(frame.getByText(lang === "en" ? /bole-buna-house\S*\/am/ : /bole-buna-house\S*$/)).toBeVisible();
    await languages.getByRole("button", { name: lang === "en" ? "English" : "አማርኛ" }).click();

    // Large screens: the summary beside the preview. Phones: summary, then the preview, then who it suits.
    const summary = await page.getByRole("region", { name: copy.current }).boundingBox();
    const box = await frame.boundingBox();
    const who = await page.getByRole("region", { name: copy.whoTitle }).boundingBox();
    if (!summary || !box || !who) throw new Error("layout not measured");
    if (wide) {
      expect(summary.x).toBeGreaterThanOrEqual(box.x + box.width);
      expect(who.x).toBeGreaterThanOrEqual(box.x + box.width);
    } else {
      expect(summary.y + summary.height).toBeLessThanOrEqual(box.y);
      expect(who.y).toBeGreaterThanOrEqual(box.y + box.height);
    }
    // Exactly one "Use this template" in view: beside the preview, or in the bar at the bottom.
    await expect(page.getByRole("link", { name: copy.use }).filter({ visible: true })).toHaveCount(1);
    await expect(page.locator("[data-use-bar]")).toBeVisible({ visible: !wide });
    if (wide) {
      // Far down a long preview, the button beside it is still in view (only the summary stays put).
      await page.mouse.wheel(0, 3000);
      await expect(page.getByRole("link", { name: copy.use }).filter({ visible: true })).toBeInViewport();
      await page.mouse.wheel(0, -3000);
    }

    await expectNoHorizontalScroll(page);
    await expectNoSeriousA11yIssues(page);
    // The other layout fits too.
    await page.getByRole("button", { name: wide ? copy.phone : copy.computer }).click();
    await expect(page.locator(`[data-frame=${wide ? "phone" : "browser"}]`)).toBeVisible();
    await expectNoHorizontalScroll(page);
  });
}

test("an unknown template answers 404", async ({ page }) => {
  const res = await page.goto("/en/templates/not-a-template");
  expect(res?.status()).toBe(404);
});

test("when a category hides every match, a link shows the matches in all templates", async ({ page }) => {
  await page.goto("/en/templates?category=food");
  await page.getByRole("searchbox", { name: "Search templates" }).fill("prayer");
  await expect(page.getByText("No template matches")).toBeVisible();
  await page.getByRole("link", { name: "See 1 matching in all templates" }).click();
  await expect(page).toHaveURL(/\/en\/templates$/);
  await expect(page.getByRole("list", { name: "Example sites" }).getByRole("listitem")).toHaveCount(1);
});
