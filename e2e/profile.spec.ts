import { expect, test, type Page } from "@playwright/test";
import { expectNoHorizontalScroll, expectNoSeriousA11yIssues, signIn } from "./helpers";

// The business profile card before a site's first build (2026-12-09). Demo AI, in-memory sandbox.

async function newSite(page: Page, lang: "en" | "am") {
  await signIn(page, { lang });
  await page.getByRole("button", { name: lang === "en" ? "Start a new site" : "አዲስ ድረ-ገጽ ይጀምሩ" }).click();
  await expect(page).toHaveURL(new RegExp(`/${lang}/build/[0-9a-f-]{36}$`));
  return page.getByRole("textbox", { name: lang === "en" ? "Your message" : /መልዕክትዎ/ });
}

test("the first message shows what it says as details to check, and builds with them", async ({ page }) => {
  const chat = await newSite(page, "en");
  const message = "My café is called Selam Coffee, in Bole, Addis Ababa. Call 0911 22 33 44 or message @selam_coffee.";
  await chat.fill(message);
  await chat.press("Enter");

  // Nothing is built yet: the card asks first, with its heading focused.
  const card = page.getByRole("region", { name: "Check your details" });
  await expect(page.getByRole("heading", { name: "Check your details" })).toBeFocused();
  await expect(card.getByLabel("Name", { exact: true })).toHaveValue("Selam Coffee");
  await expect(card.getByLabel("What you do")).toHaveValue("Café");
  await expect(card.getByLabel("Area or town")).toHaveValue("Bole, Addis Ababa");
  await expect(card.getByLabel("Phone")).toHaveValue("0911 22 33 44");
  await expect(card.getByLabel("Telegram")).toHaveValue("selam_coffee");
  await expect(page.getByText("Saved as version 1")).toHaveCount(0);
  // The language was chosen before sending: the card has the screen to itself.
  await expect(page.getByRole("group", { name: "Your site's language" })).toHaveCount(0);
  await expectNoSeriousA11yIssues(page);
  await expectNoHorizontalScroll(page);

  // Up to three feelings; the rest wait, and still pass the checks.
  const feel = card.getByRole("group", { name: /How should it feel/ });
  for (const name of ["Warm", "Modern", "Calm"]) await feel.getByText(name, { exact: true }).click();
  await expect(feel.getByRole("checkbox", { name: "Simple" })).toBeDisabled();
  await expectNoSeriousA11yIssues(page);

  // Enter in a box doesn't start the build.
  await card.getByLabel("Name", { exact: true }).press("Enter");
  await expect(card).toBeVisible();

  // A wrong phone number is caught before anything is sent.
  await card.getByLabel("Phone").fill("12");
  await card.getByRole("button", { name: "Build my site" }).click();
  await expect(card.getByLabel("Phone")).toBeFocused();
  await expect(card.getByText("Check the phone number")).toBeVisible();

  await card.getByLabel("Phone").fill("0911 22 33 44");
  await card.getByLabel("Area or town").fill("Bole");
  const sent = page.waitForRequest((r) => r.method() === "POST" && /\/messages$/.test(r.url()));
  await card.getByRole("button", { name: "Build my site" }).click();
  const body = (await sent).postDataJSON() as { text: string; profile: Record<string, unknown> };
  expect(body.text).toBe(message);
  expect(body.profile).toEqual({ name: "Selam Coffee", trade: "Café", area: "Bole", phone: "0911 22 33 44", telegram: "selam_coffee", feel: ["warm", "modern", "calm"] });
  await expect(page.getByText("Saved as version 1").first()).toBeVisible();
  await expect(card).toHaveCount(0);
  // The owner's own words stay in the chat once, as typed.
  await expect(page.getByText(message, { exact: true })).toHaveCount(1);

  // Later changes go straight to the AI.
  await chat.fill("Make the title bigger");
  await chat.press("Enter");
  await expect(page.getByText("Saved as version 2").first()).toBeVisible();
  await expect(page.getByRole("region", { name: "Check your details" })).toHaveCount(0);
});

test("Change my message puts it back in the box, unsent, and keeps what was typed on the card", async ({ page }) => {
  const chat = await newSite(page, "en");
  await chat.fill("A small shop");
  await chat.press("Enter");
  const card = page.getByRole("region", { name: "Check your details" });
  await card.getByLabel("Phone").fill("0911 22 33 44");
  await page.getByRole("button", { name: "Change my message" }).click();
  await expect(card).toHaveCount(0);
  await expect(chat).toHaveValue("A small shop");
  await expect(chat).toBeFocused();
  await expect(page.getByRole("log", { name: "Chat" }).getByText("A small shop", { exact: true })).toHaveCount(0);
  // Sending again asks again: new guesses, and the phone typed before is still there.
  await chat.fill("A small shop called Habesha Style");
  await chat.press("Enter");
  await expect(card.getByLabel("Name", { exact: true })).toHaveValue("Habesha Style");
  await expect(card.getByLabel("Phone")).toHaveValue("0911 22 33 44");
});

test("Amharic, on a phone: the card reads an Amharic message and builds", async ({ page }, info) => {
  test.skip(info.project.name !== "mobile", "The 360 px check.");
  const chat = await newSite(page, "am");
  await chat.fill("ካፌዬ ሰላም ቡና ይባላል፤ ቦሌ፣ አዲስ አበባ ይገኛል። ስልክ 0911 22 33 44።");
  await chat.press("Enter");
  const card = page.getByRole("region", { name: "መረጃዎን ያረጋግጡ" });
  await expect(card.getByLabel("ስም", { exact: true })).toHaveValue("ሰላም ቡና");
  await expect(card.getByLabel("የሥራ ዓይነት")).toHaveValue("ካፌ");
  await expect(card.getByLabel("አካባቢ ወይም ከተማ")).toHaveValue("ቦሌ፣ አዲስ አበባ");
  await expect(card.getByLabel("ስልክ")).toHaveValue("0911 22 33 44");
  await expect(card.getByLabel("ስልክ")).toHaveAttribute("dir", "ltr");
  await expectNoHorizontalScroll(page);
  await expectNoSeriousA11yIssues(page);
  await card.getByRole("button", { name: "ድረ-ገጼን ሥሩልኝ" }).click();
  await expect(page.getByText("እንደ ስሪት 1 ተቀምጧል").first()).toBeVisible();
});
