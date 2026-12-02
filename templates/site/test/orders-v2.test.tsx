import { readFileSync } from "node:fs";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { tag } from "./markup";
import { App } from "../src/App";
import { Status } from "../src/components/OrderTrack";
import { allPages, findBuiltPage } from "../src/lib/details";
import { SiteProvider } from "../src/lib/context";
import { priceConflicts, withItemKeys } from "../src/lib/items";
import { lineKey, TRACK_PATH, trackFragment, trackPage, type OrderLine } from "../src/lib/order";
import { orderMessage } from "../src/lib/order-message";
import type { TrackedOrder } from "../src/lib/order-api";
import type { Lang, Site } from "../src/lib/types";
import { onlyUsedStyles } from "../scripts/only-used-styles";

const preset = (name: string) => withItemKeys(JSON.parse(readFileSync(`presets/${name}.json`, "utf8")) as Site);
const cafe = preset("cafe");
const page = (site: Site, path: string, lang: Lang = "en") => renderToString(<App site={site} page={findBuiltPage(site, path)!} lang={lang} />);

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.resetModules();
  vi.doUnmock("../src/components/Order");
});

describe("order tracking page", () => {
  it("is built for ordering sites only, in every language, and never replaces an owner's page", () => {
    expect(allPages(cafe).map((p) => p.path)).toContain(TRACK_PATH);
    expect(findBuiltPage(cafe, TRACK_PATH)).toMatchObject({ track: true, sections: [] });
    const business = preset("business");
    expect(trackPage(business)).toBeNull();
    expect(allPages(business).map((p) => p.path)).not.toContain(TRACK_PATH);
    const own = { ...cafe, pages: [...cafe.pages, { path: TRACK_PATH, title: { en: "Track" }, sections: [] }] };
    expect(trackPage(own)).toBeNull();
    expect(allPages(own).filter((p) => p.path === TRACK_PATH)).toHaveLength(1);
  });

  it("prerenders a shell with its heading and a box that keeps its room, in English and Amharic", () => {
    const en = page(cafe, TRACK_PATH);
    expect(en).toMatch(new RegExp(`<section class="order-track"><h1 class="font-heading text-3xl font-bold tabular-nums">Your order</h1>${tag("div", { "aria-hidden": "true", class: "order-track-skeleton", "data-early": true })}</div></section>`));
    const am = page(cafe, TRACK_PATH, "am");
    expect(am).toContain(">ትዕዛዝዎ</h1>");
    // Not a menu page: no Add buttons, no sections.
    expect(en).not.toContain("order-add");
  });

  it("keeps the secret in the link's #fragment", () => {
    expect(trackFragment("A-0042", "abc_DEF-123")).toBe("#n=A-0042&t=abc_DEF-123");
  });

  it("is a stub on sites that don't take orders (only-used-styles)", () => {
    const plugin = onlyUsedStyles() as unknown as { load: (this: { addWatchFile: () => void }, id: string) => string | null };
    const stub = plugin.load.call({ addWatchFile: () => undefined }, `${process.cwd()}/src/components/Order.tsx`);
    // The starter site has no ordering: Order.tsx is the stand-in, with the tracking page as nothing.
    expect(stub).toContain("export function OrderTrackPage() { return null; }");
  });
});

describe("what the tracking page shows", () => {
  const order: TrackedOrder = {
    number: "A-0042",
    status: "placed",
    next: "pay",
    lines: [{ name: { en: "Macchiato", am: "ማኪያቶ" }, qty: 2, unitMinor: 5000 }],
    currency: "ETB",
    totalMinor: 10000,
    method: "pickup",
    txRef: null,
    pay: [{ kind: "telebirr", account: "0911 223 344", holder: { en: "Selam Coffee", am: "ሰላም ቡና" } }],
  };
  const show = (o: TrackedOrder, lang: Lang) =>
    renderToString(
      <SiteProvider site={cafe} page={findBuiltPage(cafe, TRACK_PATH)!} lang={lang}>
        <Status order={o} lang={lang} token={"t".repeat(43)} onChange={() => undefined} />
      </SiteProvider>,
    );

  it("asks a new order to pay, with the shop's accounts and a place for the transaction ID", () => {
    const html = show(order, "en");
    // Trust before paying: the amount, the name to check, and that nothing is confirmed until the shop checks.
    expect(html).toContain("Pay 100 Birr to the account below. Check that the name is Selam Coffee.");
    expect(html).toContain("until then your order is not confirmed");
    expect(html).toContain("Name on account: Selam Coffee");
    // One way to pay: nothing to choose, it is preselected.
    expect(html).not.toContain('type="radio"');
    expect(html).toContain("0911 223 344");
    expect(html).toContain("Selam Coffee");
    expect(html).toContain("Send the transaction ID");
    expect(html).toContain('aria-current="step"');
    expect(html).toMatch(/2(<!-- -->)? ×/);
    expect(html).toContain("100 Birr");
    const am = show(order, "am");
    expect(am).toContain("100 ብር ከታች ወዳለው ሂሳብ ይክፈሉ። የሂሳቡ ስም ሰላም ቡና መሆኑን ያረጋግጡ።");
    expect(am).toContain("የግብይት ቁጥር (Transaction ID)");
    // Two of the shop's accounts: the customer chooses between those (none preselected).
    const two = show({ ...order, pay: [...order.pay, { kind: "awash", account: "1000", holder: { en: "Selam" } }] }, "en");
    expect(two).toContain("Pay 100 Birr to one of the accounts below.");
    expect(two.match(/type="radio"/g)).toHaveLength(2);
    expect(two).toContain("Awash Bank");
    expect(two).not.toContain("checked");
    expect(am).toContain("ሰላም ቡና");
    expect(am).toContain("ማኪያቶ");
  });

  it("says the payment is being checked, then confirmed, ready and delivered, or cancelled", () => {
    expect(show({ ...order, status: "payment_claimed", next: "wait_confirm", txRef: "••••BC12" }, "en")).toContain("The shop is checking your payment (••••BC12)");
    expect(show({ ...order, status: "confirmed", next: "preparing", pay: [], txRef: "••••BC12" }, "en")).toContain("Payment confirmed. Your order is being prepared.");
    // No transfer (paid in person): no payment step or wording.
    const cash = show({ ...order, status: "confirmed", next: "preparing", pay: [] }, "en");
    expect(cash).toContain("Your order is confirmed and being prepared.");
    expect(cash).not.toContain("Payment");
    expect(cash).not.toContain("transaction ID");
    expect(show({ ...order, status: "ready", next: "ready", method: "delivery", pay: [] }, "am")).toContain("በቅርቡ ይደርስዎታል");
    const cancelled = show({ ...order, status: "cancelled", next: "cancelled", pay: [] }, "en");
    expect(cancelled).toContain("This order was cancelled");
    expect(cancelled).not.toContain("order-steps");
  });
});

describe("the basket with the order API", () => {
  const line: OrderLine = { key: lineKey("/menu#menu.0.1", { amountMinor: 5000, currency: "ETB" }), item: "macchiato", name: "Macchiato", price: { amountMinor: 5000, currency: "ETB" }, qty: 2 };

  async function api() {
    vi.stubEnv("VITE_DATA_API_URL", "https://api.example");
    vi.stubEnv("VITE_SITE_ID", "site-1");
    vi.stubEnv("VITE_SITE_KEY", "key-1");
    return import("../src/lib/order-api");
  }

  it("sends item keys and amounts only, and takes the lines, names and prices from the server's answer", async () => {
    const { placeOrder } = await api();
    const calls: { url: string; init: RequestInit }[] = [];
    vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => undefined });
    // A tampered basket says 1 cent; the server priced the order at 50 Birr each.
    const cheap: OrderLine = { ...line, price: { amountMinor: 1, currency: "ETB" } };
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      const lines = [{ item: "macchiato", name: { en: "Macchiato", am: "ማኪያቶ" }, qty: 2, unitMinor: 5000 }];
      return new Response(JSON.stringify({ number: "A-0001", token: "x".repeat(43), trackUrl: "https://selam.example/track-order#n=A-0001&t=x", pageUrl: "https://selam.example/track-order", currency: "ETB", totalMinor: 10000, lines }), { status: 201 });
    });
    const r = await placeOrder([cheap], { method: "pickup", name: " Abebe ", phone: "0911223344", address: "ignored", note: "" }, "am");
    expect(r).toEqual({
      ok: true,
      number: "A-0001",
      token: "x".repeat(43),
      trackUrl: "https://selam.example/track-order#n=A-0001&t=x",
      pageUrl: "https://selam.example/track-order",
      lines: [{ key: "macchiato", item: "macchiato", name: "ማኪያቶ", qty: 2, price: { amountMinor: 5000, currency: "ETB" } }],
    });
    if (!r.ok) throw new Error("placed");
    // The chat message is built from the server's lines: the shop never reads a tampered total.
    const msg = orderMessage(r.lines, { method: "pickup", name: "Abebe", phone: "", address: "", note: "" }, "Selam", "en", r);
    expect(msg).toContain("Total: 100 Birr");
    expect(msg).not.toContain("0.01");
    expect(calls[0]!.url).toBe("https://api.example/api/public/sites/site-1/orders");
    const sent = JSON.parse(String(calls[0]!.init.body)) as Record<string, unknown>;
    expect(sent).toMatchObject({ lines: [{ item: "macchiato", qty: 2 }], method: "pickup", name: "Abebe", phone: "0911223344", lang: "am", _hp: "" });
    expect(JSON.stringify(sent)).not.toContain("5000");
    expect(sent.address).toBeUndefined();
  });

  it("names refused lines and fields, and falls back to the chat when the API is down", async () => {
    const { placeOrder } = await api();
    const answer = (status: number, body: unknown) => vi.stubGlobal("fetch", async () => new Response(JSON.stringify(body), { status }));
    answer(422, { error: "lines", lines: [{ index: 0, item: "macchiato", reason: "sold_out" }] });
    expect(await placeOrder([line], { method: "pickup", name: "A", phone: "0911223344", address: "", note: "" }, "en")).toEqual({ ok: false, kind: "lines", problems: [{ index: 0, item: "macchiato", reason: "sold_out" }] });
    answer(422, { error: "invalid", field: "phone" });
    expect(await placeOrder([line], { method: "pickup", name: "A", phone: "x", address: "", note: "" }, "en")).toEqual({ ok: false, kind: "field", field: "phone" });
    answer(503, {});
    expect(await placeOrder([line], { method: "pickup", name: "A", phone: "0911223344", address: "", note: "" }, "en")).toEqual({ ok: false, kind: "down" });
    vi.stubGlobal("fetch", async () => {
      throw new TypeError("offline");
    });
    expect((await placeOrder([line], { method: "pickup", name: "A", phone: "0911223344", address: "", note: "" }, "en")).ok).toBe(false);
  });

  it("reads the order from the link, else the latest from this browser", async () => {
    const { orderFromLocation } = await api();
    const token = "a".repeat(43);
    vi.stubGlobal("localStorage", { getItem: () => JSON.stringify([{ number: "A-0007", token: "b".repeat(43) }, { number: "bad", token: "x" }]), setItem: () => undefined });
    expect(orderFromLocation({ hash: `#n=a-0042&t=${token}` })).toEqual({ number: "A-0042", token });
    expect(orderFromLocation({ hash: "#n=A-0042&t=short" })).toEqual({ number: "A-0007", token: "b".repeat(43) });
    // A secret in the address's query would reach servers and their logs: never read from there.
    expect(orderFromLocation({ hash: "", search: `?n=A-0042&t=${token}` } as Location)).toEqual({ number: "A-0007", token: "b".repeat(43) });
  });

  it("asks for an order's status with the secret in a header, never in the address", async () => {
    const { fetchOrder } = await api();
    const calls: { url: string; init: RequestInit }[] = [];
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return new Response("{}", { status: 404 });
    });
    const token = "a".repeat(43);
    expect(await fetchOrder("A-0042", token)).toEqual({ ok: false, kind: "not_found" });
    expect(calls[0]!.url).toBe("https://api.example/api/public/sites/site-1/orders/A-0042");
    expect(calls[0]!.url).not.toContain(token);
    expect(calls[0]!.init.headers).toEqual({ "X-Site-Key": "key-1", "X-Order-Token": token });
  });

  it("puts the number and the plain order page (no secret) in the chat message, in both languages", () => {
    const placed = { number: "A-0001", pageUrl: "https://selam.example/track-order" };
    const en = orderMessage([line], { method: "pickup", name: "Abebe", phone: "0911223344", address: "", note: "" }, "Selam", "en", placed);
    expect(en.split("\n")[0]).toBe("Hello Selam! I placed order A-0001 on your website:");
    expect(en).toContain("Phone: 0911223344");
    expect(en).toContain("Order page: https://selam.example/track-order\n");
    expect(en).not.toContain("#n=");
    const am = orderMessage([line], { method: "pickup", name: "", address: "", note: "" }, "ሰላም", "am", placed);
    expect(am.split("\n")[0]).toBe("ሰላም ሰላም! በድረ-ገጽዎ ትዕዛዝ A-0001 አስገብቻለሁ፦");
    expect(am).toContain("የትዕዛዝ ገጽ: ");
  });
});

describe("the basket sheet", () => {
  async function sheet(lang: Lang, withApi: boolean) {
    if (withApi) {
      vi.stubEnv("VITE_DATA_API_URL", "https://api.example");
      vi.stubEnv("VITE_SITE_ID", "site-1");
      vi.stubEnv("VITE_SITE_KEY", "key-1");
    }
    // The sheet only ever renders in the browser: here its basket is read as the browser would.
    vi.doMock("../src/components/Order", async (original) => ({ ...(await original<typeof import("../src/components/Order")>()), useOrderLines: (s: { get: () => OrderLine[] }) => s.get() }));
    // Fresh modules (the build-time settings are read once): the provider must come from the same copy.
    const [{ default: OrderSheet }, { SiteProvider: Provider }] = await Promise.all([import("../src/components/OrderSheet"), import("../src/lib/context")]);
    const lines: OrderLine[] = [{ key: "k", item: "macchiato", name: lang === "am" ? "ማኪያቶ" : "Macchiato", price: { amountMinor: 5000, currency: "ETB" }, qty: 2 }];
    const store = { get: () => lines, said: () => "", subscribe: () => () => undefined, dispatch: () => undefined };
    const site = { ...cafe, business: { ...cafe.business, telegram: "@selam_coffee" } };
    return renderToString(
      <Provider site={site} page={findBuiltPage(site, "/")!} lang={lang}>
        <OrderSheet store={store} open onClose={() => undefined} />
      </Provider>,
    );
  }

  it("places the order first when the site has the order API: name and phone asked, no chat buttons yet", async () => {
    const en = await sheet("en", true);
    expect(en).toContain(">Place order</button>");
    expect(en).toContain("Your phone");
    expect(en).toContain("You get an order number and a page to follow your order.");
    expect(en).not.toContain("t.me/");
    const am = await sheet("am", true);
    expect(am).toContain(">ትዕዛዙን ያስገቡ</button>");
    expect(am).toContain("ስልክዎ");
  });

  it("keeps today's chat order without the API (previews and demos)", async () => {
    const en = await sheet("en", false);
    expect(en).not.toContain("Place order");
    expect(en).toContain("https://t.me/selam_coffee?text=");
    expect(en).toContain("Send order on Telegram");
  });
});

describe("one price per item", () => {
  it("finds an item shown at two prices (orders charge one), and none in the presets", () => {
    const site = structuredClone(cafe);
    expect(priceConflicts(site)).toEqual([]);
    const card = site.pages.flatMap((p) => p.sections).find((s) => s.type === "cards" && s.items.some((i) => i.key === "macchiato"));
    if (card?.type !== "cards") throw new Error("no favourites card");
    const item = card.items.find((i) => i.key === "macchiato")!;
    item.price = { amountMinor: 1, currency: "ETB" };
    expect(priceConflicts(site)).toEqual([{ key: "macchiato", prices: expect.arrayContaining([{ amountMinor: 1, currency: "ETB" }]) }]);
    expect(priceConflicts(site)[0]!.prices).toHaveLength(2);
  });
});

describe("the order page's early request", () => {
  it("starts the status request from the link before the page's chunk, with the secret in a header, handed over once", async () => {
    vi.stubEnv("VITE_DATA_API_URL", "https://api.example");
    vi.stubEnv("VITE_SITE_ID", "site-1");
    vi.stubEnv("VITE_SITE_KEY", "key-1");
    const { startOrderFetch, takeEarly } = await import("../src/lib/order-early");
    const calls: { url: string; init: RequestInit }[] = [];
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => (calls.push({ url, init }), new Response("{}")));
    const token = "a".repeat(43);
    startOrderFetch("#n=A-0042&t=short");
    expect(calls).toHaveLength(0);
    startOrderFetch(`#n=A-0042&t=${token}`);
    startOrderFetch(`#n=A-0042&t=${token}`);
    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toBe("https://api.example/api/public/sites/site-1/orders/A-0042");
    expect(calls[0]!.init.headers).toEqual({ "X-Site-Key": "key-1", "X-Order-Token": token });
    expect(takeEarly("A-0007")).toBeNull();
    startOrderFetch(`#n=A-0042&t=${token}`);
    expect(await takeEarly("A-0042")).toBeInstanceOf(Response);
    expect(takeEarly("A-0042")).toBeNull();
  });
});
