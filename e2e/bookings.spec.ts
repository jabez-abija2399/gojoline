import { expect, test } from "@playwright/test";
import { expectNoHorizontalScroll, expectNoSeriousA11yIssues, signIn } from "./helpers";
import { publishedSite, serveSite } from "./published-site";

test("bookings: the owner sets hours, a customer books a time, the owner confirms, the booking page shows it, the time is then full", async ({ page }, info) => {
  test.setTimeout(300_000);
  const projectId = await publishedSite(page, info, "Selam Salon with bookings", "bk");
  const { siteKey, origin, siteJson } = (await (await page.request.get(`/api/test/site?projectId=${projectId}`)).json()) as { siteKey: string; origin: string; siteJson: string };

  // The owner sets bookings up: services from the site in one tap, the default hours, one at a time.
  await page.goto(`/en/dashboard/${projectId}?tab=info`);
  // Off at first: a compact card, rendered with the page (nothing moves in after it loads).
  const setup = page.getByRole("region", { name: /^(Bookings|Take bookings on your site)$/ });
  await expect(page.getByRole("heading", { name: "Take bookings on your site" })).toBeVisible();
  await expectNoSeriousA11yIssues(page);
  await setup.getByRole("switch", { name: "Take bookings on my site" }).check();
  await setup.getByRole("button", { name: "Use the 2 services from your site" }).click();
  await expect(setup.getByLabel("Name (English)").first()).toHaveValue("Haircut");
  // Open every day (Sunday copies Monday's hours), so the test doesn't depend on today's weekday.
  await setup.getByRole("switch", { name: "Sunday: open" }).check();
  await setup.getByRole("button", { name: "Copy Monday to every day" }).click();
  await setup.getByRole("button", { name: /^Change Monday's hours/ }).click();
  await expect(setup.getByLabel("Monday From").first()).toHaveValue("09:00");
  await setup.getByText("More settings").click();
  await setup.getByLabel("Earliest booking").fill("0");
  await expectNoHorizontalScroll(page);
  await setup.getByRole("button", { name: "Save booking settings" }).click();
  await expect(setup.getByRole("status")).toHaveText("Saved. Your site shows the new times now.");
  // As the page opens (whatever sits under a fixed bar after scrolling counts as covered for axe).
  await page.evaluate(() => window.scrollTo(0, 0));
  await expectNoSeriousA11yIssues(page);

  const cleanup = await serveSite(page.context(), info, { origin, siteKey, siteJson, projectId });
  try {
    const customer = await page.context().newPage();
    await customer.clock.install();
    await customer.goto(origin);
    await customer.getByRole("button", { name: "Book Haircut" }).click();
    await expect(customer.getByRole("dialog", { name: "Book a time" })).toBeVisible();
    // Its title changes once the request is sent.
    const sheet = customer.locator("dialog.booking-sheet");
    const times = sheet.getByRole("group", { name: "Choose a time" });
    await expect(times.getByRole("radio").first()).toBeAttached();
    // The first free time of the first open day, as the sheet chose it.
    const chosenDay = await sheet.getByRole("group", { name: "Choose a day" }).getByRole("radio", { checked: true }).getAttribute("aria-label");
    const firstTime = await times.getByRole("radio").first().getAttribute("aria-label");
    await sheet.locator(".booking-slot").first().click();
    await expect(times.getByRole("radio").first()).toBeChecked();
    await sheet.getByLabel("Your name").fill("Abebe");
    await sheet.getByLabel("Your phone").fill("0911 22 33 44");
    await expectNoHorizontalScroll(customer);
    await expectNoSeriousA11yIssues(customer);
    await customer.clock.fastForward(2000);
    await sheet.getByRole("button", { name: "Request this time" }).click();
    await expect(customer.getByRole("dialog", { name: "Request sent. Not confirmed yet." })).toBeVisible();
    await expect(sheet.getByText(/Selam Salon hasn't confirmed yet\. Your time is held for you\. They may call you on 0911 22 33 44\./)).toBeVisible();
    await expect(sheet.getByText("B-0001", { exact: true })).toBeVisible();
    // The chat message has the number and the plain page, never the secret.
    const telegram = decodeURIComponent((await sheet.getByRole("link", { name: "Send on Telegram" }).getAttribute("href"))!);
    expect(telegram).toContain("Booking B-0001.");
    expect(telegram).toContain(`Booking page: ${origin}/my-booking\n`);
    expect(telegram).not.toContain("#n=");
    await sheet.getByRole("link", { name: "Open my booking page" }).click();

    await expect(customer).toHaveURL(new RegExp(`^${origin}/my-booking#n=B-0001&t=[\\w-]{43}$`));
    await expect(customer.getByRole("heading", { level: 1, name: "Booking B-0001" })).toBeVisible();
    await expect(customer.locator(".booking-status")).toHaveText("Not confirmed yet");
    await expect(customer.getByText(/Haircut · 30 min · 300 Birr/)).toBeVisible();
    await expectNoHorizontalScroll(customer);
    await expectNoSeriousA11yIssues(customer);

    // The owner confirms in Messages.
    await page.goto(`/en/dashboard/${projectId}?tab=messages`);
    const list = page.getByRole("region", { name: "Bookings" });
    await list.getByRole("button", { name: /Open booking B-0001\b/ }).click();
    const detail = page.getByRole("dialog", { name: "Booking B-0001" });
    await expect(detail.getByText("0911 22 33 44")).toBeVisible();
    await expectNoSeriousA11yIssues(page);
    await expectNoHorizontalScroll(page);
    await detail.getByRole("button", { name: "Confirm" }).click();
    await expect(detail.getByRole("status")).toHaveText("Booking B-0001 confirmed. The customer sees it on their booking page.");
    await expect(detail.getByRole("button", { name: "Done" })).toBeFocused();

    // The customer's page shows it after a refresh.
    await customer.getByRole("button", { name: "Refresh" }).click();
    await expect(customer.locator(".booking-status")).toHaveText("Confirmed");
    await expect(customer.locator(".booking-next-text")).toHaveText("Your booking is confirmed. Please come on time.");

    // The same time is now full for the next customer.
    const next = await page.context().newPage();
    await next.goto(origin);
    await next.getByRole("button", { name: "Book Haircut" }).click();
    const sheet2 = next.getByRole("dialog", { name: "Book a time" });
    await expect(sheet2.getByRole("group", { name: "Choose a time" }).getByRole("radio").first()).toBeAttached();
    // In the afternoon the booked time can be the day's last free one: that day is then shown as
    // full (disabled) and the sheet opens on the next day. Otherwise the day still opens without that time.
    const days2 = sheet2.getByRole("group", { name: "Choose a day" });
    const bookedDay = days2.getByRole("radio", { name: chosenDay!, exact: true });
    if ((await bookedDay.count()) > 0) {
      // The radio is visually hidden inside its day card (a <label>): tap the card.
      await bookedDay.locator("xpath=..").click();
      await expect(bookedDay).toBeChecked();
      await expect(sheet2.getByRole("group", { name: "Choose a time" }).getByRole("radio", { name: firstTime!, exact: true })).toHaveCount(0);
    } else {
      await expect(days2.getByRole("radio", { name: new RegExp(`^${chosenDay}, `) })).toBeDisabled();
    }

    // In Amharic too, with the Ethiopian clock reading.
    await customer.goto(`${origin}/am/my-booking${new URL(customer.url()).hash}`);
    await expect(customer.getByRole("heading", { level: 1, name: "ቀጠሮ B-0001" })).toBeVisible();
    await expect(customer.locator(".booking-facts")).toContainText(/ከ(ጠዋቱ|ቀኑ|ምሽቱ|ሌሊቱ) \d+ ሰዓት/);
    await expectNoHorizontalScroll(customer);
  } finally {
    cleanup();
  }
});

test("bookings: another owner can't see or change them, and the secret never goes in the address", async ({ page, browser }, info) => {
  test.setTimeout(180_000);
  const projectId = await publishedSite(page, info, "Selam Salon with bookings", "bk2");
  const { siteKey, origin } = (await (await page.request.get(`/api/test/site?projectId=${projectId}`)).json()) as { siteKey: string; origin: string };
  const base = String(info.project.use.baseURL);
  const all = { mon: [{ from: "00:00", to: "24:00" }], tue: [{ from: "00:00", to: "24:00" }], wed: [{ from: "00:00", to: "24:00" }], thu: [{ from: "00:00", to: "24:00" }], fri: [{ from: "00:00", to: "24:00" }], sat: [{ from: "00:00", to: "24:00" }], sun: [{ from: "00:00", to: "24:00" }] };
  const saved = await page.request.put(`/api/projects/${projectId}/bookings/settings`, {
    headers: { origin: base },
    data: { settings: { enabled: true, hours: all, stepMin: 60, capacity: 1, maxPeople: 1, leadHours: 0, horizonDays: 7, cancelHours: 0, daysOff: [] }, services: [{ name: { en: "Haircut" }, durationMin: 60 }] },
  });
  expect(saved.status()).toBe(200);
  const slots = (await (await page.request.get(`/api/public/sites/${projectId}/bookings/slots?key=${encodeURIComponent(siteKey)}&days=2`, { headers: { Origin: origin } })).json()) as { days: { date: string; slots: { t: string }[] }[] };
  const day = slots.days.find((d) => d.slots.length)!;
  const ask = (ip: string) => page.request.post(`/api/public/sites/${projectId}/bookings`, { headers: { Origin: origin, "X-Site-Key": siteKey, "X-Real-IP": ip }, data: { service: "haircut", date: day.date, time: day.slots.at(-1)!.t, people: 1, name: "Abebe", phone: "0911223344", _hp: "", _ms: 5000 } });
  // Two requests for the last place at once: one wins.
  const [a, b] = await Promise.all([ask(`10.7.${info.parallelIndex}.1`), ask(`10.7.${info.parallelIndex}.2`)]);
  expect([a.status(), b.status()].sort()).toEqual([201, 409]);
  const won = (a.status() === 201 ? await a.json() : await b.json()) as { number: string; token: string };
  // The secret is refused in the address.
  expect((await page.request.get(`/api/public/sites/${projectId}/bookings/${won.number}?t=${won.token}`, { headers: { Origin: origin } })).status()).toBe(400);
  expect((await page.request.post(`/api/public/sites/${projectId}/bookings`, { headers: { Origin: "https://evil.example", "X-Site-Key": siteKey }, data: {} })).status()).toBe(403);

  const other = await browser.newContext();
  const mallory = await other.newPage();
  await signIn(mallory);
  expect((await mallory.request.get(`/api/projects/${projectId}/bookings`)).status()).toBe(404);
  expect((await mallory.request.get(`/api/projects/${projectId}/bookings/${won.number}`)).status()).toBe(404);
  expect((await mallory.request.get(`/api/projects/${projectId}/bookings/settings`)).status()).toBe(404);
  expect((await mallory.request.post(`/api/projects/${projectId}/bookings/${won.number}`, { data: { action: "confirm" }, headers: { origin: base } })).status()).toBe(404);
  // Without the session's origin (CSRF) even the owner can't act.
  expect((await page.request.post(`/api/projects/${projectId}/bookings/${won.number}`, { data: { action: "confirm" }, headers: { origin: "https://evil.example" } })).status()).toBe(403);
  const owner = await page.request.get(`/api/projects/${projectId}/bookings/${won.number}`);
  expect((await owner.json()).booking).toMatchObject({ status: "requested", phone: "0911223344" });
  await other.close();
});
