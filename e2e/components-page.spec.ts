import { expect, test } from "@playwright/test";
import { expectNoHorizontalScroll, expectNoSeriousA11yIssues } from "./helpers";

for (const lang of ["en", "am"] as const) {
  test(`components page in ${lang}: examples work, install commands point at real registry files`, async ({ page, request }) => {
    await page.goto(`/${lang}/components`);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(lang === "en" ? "Components for Ethiopian websites" : "ለኢትዮጵያ ድረ-ገጾች የተዘጋጁ ክፍሎች");
    // The Ethiopian date is today's, written the Ethiopian way.
    await expect(page.locator("time").first()).toContainText(lang === "en" ? "E.C." : "ዓ.ም.");
    // The order button opens Telegram with the order written out.
    const order = page.getByRole("link", { name: lang === "en" ? "Send order on Telegram" : "ትዕዛዙን በቴሌግራም ይላኩ" });
    await expect(order).toHaveAttribute("href", /^https:\/\/t\.me\/gojoline_bot\?text=.*300/);
    const commands = await page.locator("code").allTextContents();
    expect(commands).toHaveLength(3);
    for (const cmd of commands) {
      const path = new URL(cmd.split(" ").pop()!).pathname;
      const res = await request.get(path);
      expect(res.status(), path).toBe(200);
      expect((await res.json()).files.length).toBeGreaterThan(0);
    }
    await expectNoHorizontalScroll(page);
    await expectNoSeriousA11yIssues(page);
  });
}
