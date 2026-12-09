import { expect, test, type Page } from "@playwright/test";
import { buildFirst, expectNoHorizontalScroll, expectNoSeriousA11yIssues, signIn } from "./helpers";

// Runs against the deterministic demo AI and in-memory sandbox (E2E=1): no cost, no network.
const TEXT = {
  en: {
    start: "Start a new site",
    saved1: /Saved as version 1/,
    saved2: /Saved as version 2/,
    open: "Add a section",
    faq: "Questions and answers",
    added: /^I added “Questions and answers” to the “Home” page, after “[^”]+”\./,
    ask: "Tell me your 3 most common questions",
    after: /^After “(Questions people ask|ብዙ ጊዜ የሚጠየቁ ጥያቄዎች)”$/,
    where: "Where on the page",
    already: "Already on this page",
    undo: "Undo this change",
    restored: "Brought back version 1",
    chat: "Chat",
    preview: "Preview",
  },
  am: {
    start: "አዲስ ድረ-ገጽ ይጀምሩ",
    saved1: /ስሪት 1/,
    saved2: /ስሪት 2/,
    open: "ክፍል ይጨምሩ",
    faq: "ጥያቄና መልስ",
    added: /^«ጥያቄና መልስ»ን ወደ «[^»]+» ገጽ፣ ከ«[^»]+» በኋላ ጨምሬያለሁ።/,
    ask: "በብዛት የሚጠየቁትን 3 ጥያቄዎችና መልሶቻቸውን ይንገሩኝ",
    after: /^ከ«(ብዙ ጊዜ የሚጠየቁ ጥያቄዎች|Questions people ask)» በኋላ$/,
    where: "በገጹ ላይ የት",
    already: "በዚህ ገጽ ላይ አለ",
    undo: "ይህን ለውጥ ይመልሱ",
    restored: "ስሪት 1 ተመልሷል",
    chat: "ውይይት",
    preview: "ቅድመ-ዕይታ",
  },
} as const;

async function newSite(page: Page, lang: "en" | "am") {
  await signIn(page, { lang });
  await page.goto(`/${lang}/build`);
  await page.getByRole("button", { name: TEXT[lang].start }).click();
  await expect(page).toHaveURL(new RegExp(`/${lang}/build/[0-9a-f-]{36}$`));
  const chat = page.getByRole("textbox", { name: /Your message|መልዕክትዎ/ });
  await chat.fill("Selam Coffee");
  await chat.press("Enter");
  await buildFirst(page, lang);
  await expect(page.getByText(TEXT[lang].saved1).first()).toBeVisible();
}

for (const lang of ["en", "am"] as const) {
  test(`add a section in one tap (${lang}): no AI, a new version, the chat says how to fill it, Undo takes it away`, async ({ page }, info) => {
    const t = TEXT[lang];
    const phone = info.project.name === "mobile";
    await newSite(page, lang);
    const left = await page.getByText(/\d+ changes? left|\d+ ለውጦ?ች? ቀር/).first().textContent();
    const toChat = async () => {
      if (phone) await page.getByRole("tab", { name: t.chat }).click();
    };
    const opener = page.getByRole("button", { name: t.open }).filter({ visible: true });
    const dialog = page.getByRole("dialog", { name: t.open });
    const where = dialog.getByLabel(t.where);
    const hasFaq = () => where.locator("option").filter({ hasText: t.after });

    // Escape closes it and hands focus back to its button; it opens again.
    await opener.click();
    await expect(dialog).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(opener).toBeFocused();
    await opener.click();
    await expect(dialog.getByRole("button", { name: new RegExp(`^${t.faq} `) })).toBeVisible();
    await expect(hasFaq()).toHaveCount(0);
    await expect(dialog.getByRole("button", { name: new RegExp(`^${t.faq} `) })).not.toContainText(t.already);
    await expectNoHorizontalScroll(page);
    await expectNoSeriousA11yIssues(page);

    await dialog.getByRole("button", { name: new RegExp(`^${t.faq} `) }).click();
    await expect(dialog).toBeHidden();
    // Phones go straight to the site with its new section, keyboard focus on the Preview tab; computers back to the message box.
    if (phone) {
      await expect(page.getByRole("tab", { name: t.preview })).toHaveAttribute("aria-selected", "true");
      await expect(page.getByRole("tab", { name: t.preview })).toBeFocused();
    } else await expect(page.getByRole("textbox", { name: /Your message|መልዕክትዎ/ })).toBeFocused();
    await toChat();
    await expect(page.getByText(t.added).first()).toBeVisible();
    await expect(page.getByText(t.ask).first()).toBeVisible();
    await expect(page.getByText(t.saved2).first()).toBeVisible();
    // It was free: no AI change was used.
    await expect(page.getByText(/\d+ changes? left|\d+ ለውጦ?ች? ቀር/).first()).toHaveText(left!);

    // The site now has the section: the gallery lists it on the home page (the e2e preview is a blank stand-in).
    await opener.click();
    await expect(hasFaq()).toHaveCount(1);
    await expect(dialog.getByRole("button", { name: new RegExp(`^${t.faq} `) })).toContainText(t.already);
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();

    // Undo brings the previous version back, without the section.
    await page.getByRole("button", { name: t.undo }).filter({ visible: true }).click();
    await expect(page.getByText(t.restored).first()).toBeVisible();
    await opener.click();
    await expect(dialog.getByRole("button", { name: new RegExp(`^${t.faq} `) })).toBeVisible();
    await expect(hasFaq()).toHaveCount(0);
  });
}

test("the add-a-section API takes only known blocks, real pages and the owner's own sites", async ({ page }) => {
  await newSite(page, "en");
  const id = page.url().split("/").pop()!;
  const post = (data: unknown, project = id) => page.request.post(`/api/projects/${project}/blocks`, { data, headers: { origin: String(test.info().project.use.baseURL) } });
  expect((await post({ block: "nope", page: "/" })).status()).toBe(400);
  expect((await post({ block: "faq", page: "/", extra: 1 })).status()).toBe(400);
  expect((await post({ block: "faq", page: "javascript:x" })).status()).toBe(400);
  expect((await post({ block: "faq", page: "/", position: 0 })).status()).toBe(400);
  expect((await post({ block: "faq", page: "/nope" })).status()).toBe(400);
  expect((await post({ block: "faq", page: "/" }, "00000000-0000-4000-8000-000000000000")).status()).toBe(404);
  const ok = await post({ block: "team", page: "/menu" });
  expect(ok.status()).toBe(200);
  expect((await ok.json()).version.number).toBe(2);
  const list = await (await page.request.get(`/api/projects/${id}/blocks`)).json();
  expect(list.pages.find((p: { path: string }) => p.path === "/menu").sections.map((s: { type: string }) => s.type)).toContain("cards");
});
