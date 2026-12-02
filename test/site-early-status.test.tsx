// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act } from "preact/test-utils";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { App } from "@/templates/site/src/App";
// Hydrates as published sites do (Preact), and logs any difference from the prerendered markup.
import { hydrateRoot } from "@/templates/site/src/lib/hydration-check";
import { allPages } from "@/templates/site/src/lib/details";
import { bookingEarlyCode, orderEarlyCode } from "@/templates/site/src/lib/early-scripts";
import { withItemKeys } from "@/templates/site/src/lib/items";
import type { Lang, Site } from "@/templates/site/src/lib/types";

/*
 * The order and booking pages show their status before the page's script has loaded: the early
 * script (lib/early-scripts.ts) writes it into the prerendered page when the answer comes. Then
 * the page hydrates without a mismatch and its own script draws the same status in the same place.
 */

const TOKEN = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQ";
const order = {
  number: "A-0042",
  status: "placed",
  next: "pay",
  currency: "ETB",
  totalMinor: 45000,
  method: "pickup",
  txRef: null,
  lines: [{ name: { en: "Macchiato", am: "ማኪያቶ" }, qty: 2, unitMinor: 6000 }],
  pay: [{ kind: "telebirr", account: "0911 223 344", holder: { en: "Selam Coffee", am: "ሰላም ቡና" } }],
};
const booking = {
  number: "B-0042",
  status: "requested",
  service: { name: { en: "Haircut", am: "የፀጉር ቁርጥ" }, durationMin: 60 },
  date: "2026-12-05",
  time: "15:00",
  endTime: "16:00",
  people: 1,
  canCancel: true,
  cancelledBy: null,
  cancelHours: 2,
  expiresAt: "2026-12-04T15:00:00.000Z",
};

function preset(name: string, booking = false): Site {
  const site = JSON.parse(readFileSync(`templates/site/presets/${name}.json`, "utf8")) as Site;
  if (booking) site.pages[0]!.sections.push({ type: "booking", heading: { en: "Book a time", am: "ቀጠሮ ይያዙ" }, services: [{ name: { en: "Haircut", am: "የፀጉር ቁርጥ" }, duration: 60 }] } as Site["pages"][number]["sections"][number]);
  return withItemKeys(site);
}

const tick = () => new Promise((r) => setTimeout(r, 0));

async function open(site: Site, path: string, lang: Lang, hash: string, code: string, answer: unknown) {
  window.matchMedia ??= (() => ({ matches: true, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
  const page = allPages(site).find((p) => p.path === path)!;
  history.replaceState(null, "", `${lang === "am" ? "/am" : ""}${path}#${hash}`);
  document.documentElement.lang = lang;
  document.body.innerHTML = `<div id="root">${renderToString(createElement(App, { site, page, lang }))}</div>`;
  const requests: { url: string; headers: Record<string, string> }[] = [];
  vi.stubGlobal("fetch", (url: string, init: { headers: Record<string, string> }) => {
    requests.push({ url, headers: init.headers });
    return Promise.resolve(new Response(JSON.stringify(answer), { status: 200, headers: { "content-type": "application/json" } }));
  });
  // The early script runs as the page loads.
  new Function(code)();
  for (let i = 0; i < 5; i++) await tick();
  return { page, requests, root: document.getElementById("root")! };
}

async function hydrate(site: Site, page: ReturnType<typeof allPages>[number], lang: Lang, root: HTMLElement) {
  const errors: unknown[] = [];
  const log = console.error;
  console.error = (...a: unknown[]) => void errors.push(a);
  // The heading as hydration leaves it, before the page's own chunk draws the status.
  let hydrated: string | null | undefined;
  try {
    await act(async () => {
      hydrateRoot(root, createElement(App, { site, page, lang }));
      hydrated = root.querySelector("h1")?.textContent;
    });
    // The page's own chunk arrives and takes over.
    for (let i = 0; i < 20 && root.querySelector("[data-early]"); i++) await act(async () => void (await new Promise((r) => setTimeout(r, 20))));
  } finally {
    console.error = log;
  }
  return { hydrated, errors: errors.filter((e) => /hydrat|did not match|Expected a DOM node/i.test(String(e))) };
}

afterEach(() => {
  vi.unstubAllGlobals();
  delete (window as { __gojoOrder?: unknown }).__gojoOrder;
  delete (window as { __gojoBooking?: unknown }).__gojoBooking;
});

describe("the order page's status before its script", () => {
  it.each(["en", "am"] as const)("is written into the page when the answer comes, then drawn the same by the page (%s)", async (lang) => {
    const site = preset("cafe");
    const code = orderEarlyCode({ api: "https://app.example/api/public/sites/s1/orders/", siteKey: "key-1", languages: site.languages });
    const { page, requests, root } = await open(site, "/track-order", lang, `n=a-0042&t=${TOKEN}`, code, order);
    // One request, the secret in a header (never the address).
    expect(requests).toEqual([{ url: "https://app.example/api/public/sites/s1/orders/A-0042", headers: { "X-Site-Key": "key-1", "X-Order-Token": TOKEN } }]);
    const early = { h1: root.querySelector(".order-track h1")!.textContent, steps: [...root.querySelectorAll(".order-steps li")].map((li) => [li.textContent, li.getAttribute("aria-current"), li.hasAttribute("data-done")]), next: root.querySelector(".order-next-text")?.textContent };
    expect(early.h1).toBe(lang === "en" ? "Order A-0042" : "ትዕዛዝ A-0042");
    expect(early.next).toContain(lang === "en" ? "Pay 450 Birr to the account below. Check that the name is Selam Coffee." : "450 ብር ከታች ወዳለው ሂሳብ ይክፈሉ። የሂሳቡ ስም ሰላም ቡና");
    expect(early.steps[0]).toEqual([lang === "en" ? "Order placed" : "ትዕዛዝ ገብቷል", "step", false]);
    expect(root.querySelector("[data-early]")!.getAttribute("aria-hidden")).toBeNull();
    // The accounts the text points to are there too (the page adds Copy buttons when it takes over).
    const accounts = root.querySelector(".order-accounts")!;
    expect(accounts.textContent).toContain("0911 223 344");
    expect(accounts.textContent).toContain(lang === "en" ? "Name on account: Selam Coffee" : "ሰላም ቡና");
    expect(accounts.querySelector("button")).toBeNull();
    const heading = root.querySelector(".order-track h1");

    const { errors, hydrated } = await hydrate(site, page, lang, root);
    expect(errors).toEqual([]);
    // Hydrating keeps what the early script wrote (lib/painted.ts): no flash of the page's title.
    expect(hydrated).toBe(early.h1);
    // The page's script drew the same status where the early one was, with the rest of the page, and no skeleton.
    expect(root.querySelector("[data-early]")).toBeNull();
    expect(root.querySelector(".order-track-skeleton")).toBeNull();
    expect(root.querySelector(".order-track h1")!.textContent).toBe(early.h1);
    expect(root.querySelector(".order-next-text")!.textContent).toBe(early.next);
    expect([...root.querySelectorAll(".order-steps li")].map((li) => [li.textContent, li.getAttribute("aria-current"), li.hasAttribute("data-done")])).toEqual(early.steps);
    expect(root.querySelector(".order-accounts")?.textContent).toContain("0911 223 344");
    expect(root.querySelector(".order-accounts button")).not.toBeNull();
    // One heading for the page's whole life: the same element, not replaced (screen readers keep their place).
    expect(root.querySelectorAll("h1")).toHaveLength(1);
    expect(root.querySelector(".order-track h1")).toBe(heading);
  });

  it("asks nothing for a link without a valid order number or token, and leaves the page as it was", async () => {
    const site = preset("cafe");
    const code = orderEarlyCode({ api: "https://app.example/o/", siteKey: "k", languages: site.languages });
    const { requests, root } = await open(site, "/track-order", "en", "n=A-0042&t=short", code, order);
    expect(requests).toEqual([]);
    expect(root.querySelector("[data-early]")!.childNodes.length).toBe(0);
  });

  it("leaves the page alone when the answer isn't this order", async () => {
    const site = preset("cafe");
    const code = orderEarlyCode({ api: "https://app.example/o/", siteKey: "k", languages: site.languages });
    const { root } = await open(site, "/track-order", "en", `n=A-0043&t=${TOKEN}`, code, order);
    expect(root.querySelector(".order-track h1")!.textContent).toBe("Your order");
    expect(root.querySelector("[data-early]")!.childNodes.length).toBe(0);
  });
});

describe("the booking page's status before its script", () => {
  it.each(["en", "am"] as const)("is written into the page, then drawn the same by the page (%s)", async (lang) => {
    const site = preset("salon", true);
    const business = { en: "Selam Salon", am: "ሰላም ሳሎን" };
    const code = bookingEarlyCode({ api: "https://app.example/api/public/sites/s1/bookings/", siteKey: "key-1", languages: site.languages, business });
    const { page, requests, root } = await open(site, "/my-booking", lang, `n=B-0042&t=${TOKEN}`, code, booking);
    expect(requests).toEqual([{ url: "https://app.example/api/public/sites/s1/bookings/B-0042", headers: { "X-Site-Key": "key-1", "X-Booking-Token": TOKEN } }]);
    const early = { h1: root.querySelector(".booking-track h1")!.textContent, status: root.querySelector(".booking-status")?.textContent, next: root.querySelector(".booking-next-text")?.textContent };
    expect(early.h1).toBe(lang === "en" ? "Booking B-0042" : "ቀጠሮ B-0042");
    expect(early.status).toBe(lang === "en" ? "Not confirmed yet" : "ገና አልተረጋገጠም");
    const name = (site.name as Record<string, string>)[lang] ?? (site.name as Record<string, string>).en;
    // The page names the business as the site does (the early script was given another name here).
    expect(early.next).toContain(business[lang]);

    const heading = root.querySelector(".booking-track h1");
    const { errors, hydrated } = await hydrate(site, page, lang, root);
    expect(errors).toEqual([]);
    // Hydrating keeps what the early script wrote (lib/painted.ts): no flash of the page's title.
    expect(hydrated).toBe(early.h1);
    expect(root.querySelector("[data-early]")).toBeNull();
    expect(root.querySelector(".booking-track-skeleton")).toBeNull();
    expect(root.querySelectorAll("h1")).toHaveLength(1);
    expect(root.querySelector(".booking-track h1")).toBe(heading);
    expect(root.querySelector(".booking-track h1")!.textContent).toBe(early.h1);
    expect(root.querySelector(".booking-status")!.textContent).toBe(early.status);
    expect(root.querySelector(".booking-next-text")!.textContent).toBe(early.next!.replace(business[lang], name));
    expect(root.querySelector(".booking-facts")).not.toBeNull();
  });
});
