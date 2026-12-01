import { beforeEach, describe, expect, it } from "vitest";
import { MemoryOrderStore } from "@/lib/orders/memory-store";
import { newOrderToken } from "@/lib/orders/token";
import type { Order, PlaceOrder } from "@/lib/orders/types";
import { MemoryProjectStore } from "@/lib/projects/memory-store";
import { MemoryRateLimiter } from "@/lib/rate-limit";
import { handleUpdate, type BotDeps } from "./bot";
import { MemoryTelegramClient } from "./client";
import { claimAlert, newOrderAlert, TelegramOrderNotifier } from "./orders";
import { MemoryTelegramStore } from "./store";

let deps: BotDeps;
let client: MemoryTelegramClient;
let tg: MemoryTelegramStore;
let projects: MemoryProjectStore;
let orders: MemoryOrderStore;
const owners = new Map<string, string>();
let n = 0;
const msg = (text: string) => ({ update_id: ++n, message: { chat: { id: 42, type: "private" }, from: { username: "abebe" }, text } });
const last = () => client.sent.at(-1)?.html ?? "";

const order = (projectId: string, over: Partial<PlaceOrder["contact"]> = {}): PlaceOrder => ({
  projectId,
  tokenHash: newOrderToken().hash,
  lines: [{ key: "macchiato", name: { en: "Macchiato", am: "ማኪያቶ" }, unitMinor: 5000, qty: 2 }],
  currency: "ETB",
  totalMinor: 10000,
  lang: "en",
  contact: { method: "delivery", name: "Abebe <b>", phone: "0911223344", address: "Bole & Edna", note: null, ...over },
});

beforeEach(async () => {
  client = new MemoryTelegramClient();
  tg = new MemoryTelegramStore();
  projects = new MemoryProjectStore();
  orders = new MemoryOrderStore(async (id) => owners.get(id) ?? null);
  // Orders work without the Business plan (no AI involved).
  deps = { store: tg, client, builder: { store: projects } as unknown as BotDeps["builder"], publish: null, limiter: new MemoryRateLimiter(), canEditByTelegram: async () => false, orders };
  const code = await tg.createLinkCode("alice", "en");
  await handleUpdate(deps, msg(`/start ${code}`));
});

async function site(name: string, owner = "alice") {
  const p = await projects.createProject(owner, { name, locale: "en" });
  owners.set(p.id, owner);
  return p;
}

describe("order alerts", () => {
  it("name the order, its lines and total, the contact, and the commands; owner words are escaped", async () => {
    const p = await site("Selam");
    const o: Order = await orders.place(order(p.id));
    const html = newOrderAlert(o, "Selam <Café>", "en");
    expect(html).toContain("New order A-0001 on “Selam &lt;Café&gt;”");
    expect(html).toContain("2 × Macchiato: 100 Birr");
    expect(html).toContain("<b>Total: 100 Birr</b>");
    expect(html).toContain("Deliver to: Bole &amp; Edna");
    expect(html).toContain("Name: Abebe &lt;b&gt;");
    expect(html).toContain("<code>/order A-0001 confirm</code>");
    expect(newOrderAlert(o, "Selam", "am")).toContain("2 × ማኪያቶ: 100 ብር");
  });

  it("say a claim is only a claim, to check against the owner's own statement", async () => {
    const p = await site("Selam");
    const t = newOrderToken();
    const o = await orders.place({ ...order(p.id), tokenHash: t.hash });
    const r = await orders.claim(p.id, o.seq, t.hash, "FT24123ABC12", "telebirr");
    if (!r.ok) throw new Error("claim");
    // The amount owed is in the alert, so the owner checks their statement for the right sum.
    expect(claimAlert(r.order, "Selam", "en")).toContain("says they paid 100 Birr by Telebirr, transaction ID <code>FT24123ABC12</code>. Check that 100 Birr reached your own account");
    expect(claimAlert(r.order, "Selam", "en")).not.toContain("already used");
    // The same ID on another order is flagged, and confirming then needs "yes".
    const reused = claimAlert(r.order, "Selam", "en", ["A-0007"]);
    expect(reused).toContain("<b>⚠️ This transaction ID is already used on A-0007.");
    expect(reused).toContain("<code>/order A-0001 confirm yes</code>");
    expect(claimAlert(r.order, "Selam", "am", ["A-0007"])).toContain("በA-0007 ላይም አለ");
  });

  it("go to the owner's linked chat only", async () => {
    const p = await site("Selam");
    const o = await orders.place(order(p.id));
    const notifier = new TelegramOrderNotifier(tg, client, projects);
    const before = client.sent.length;
    await notifier.notify("placed", o, { siteId: "s", projectId: p.id, ownerId: "alice", siteKey: "k", status: "published", url: null, customDomain: null, offline: false });
    expect(client.sent.length).toBe(before + 1);
    expect(last()).toContain("New order A-0001 on “Selam”");
    await notifier.notify("placed", o, { siteId: "s", projectId: p.id, ownerId: "nobody", siteKey: "k", status: "published", url: null, customDomain: null, offline: false });
    expect(client.sent.length).toBe(before + 1);
  });
});

describe("/orders and /order", () => {
  it("list the chosen site's open orders, show one, and move it on", async () => {
    const p = await site("Selam");
    await handleUpdate(deps, msg("/orders"));
    expect(last()).toContain("No open orders on “Selam”");
    await orders.place(order(p.id));
    await handleUpdate(deps, msg("/orders"));
    expect(last()).toContain("<code>A-0001</code> · new · 100 Birr · Abebe &lt;b&gt;");
    await handleUpdate(deps, msg("/order a-1"));
    expect(last()).toContain("<b>A-0001</b> · new · Selam");
    await handleUpdate(deps, msg("/order A-0001 confirm"));
    expect(last()).toBe("Confirmed A-0001 on “Selam”. The customer sees it on their order page.");
    await handleUpdate(deps, msg("/order A-0001 ready"));
    await handleUpdate(deps, msg("/order A-0001 delivered"));
    expect(last()).toBe("A-0001 on “Selam” is marked delivered.");
    await handleUpdate(deps, msg("/order A-0001 cancel yes"));
    expect(last()).toBe("A-0001 on “Selam” is delivered now, so that can't be done.");
  });

  it("ask before cancelling", async () => {
    const p = await site("Selam");
    await orders.place(order(p.id));
    await handleUpdate(deps, msg("/order A-0001 cancel"));
    expect(last()).toContain("<code>/order A-0001 cancel yes</code>");
    expect((await orders.get("alice", p.id, 1))!.order.status).toBe("placed");
    await handleUpdate(deps, msg("/order A-0001 cancel yes"));
    expect(last()).toBe("A-0001 on “Selam” is cancelled.");
  });

  it("show a number from the owner's other site, change it only on the chosen site, ask when it's on two, never reach another owner's", async () => {
    const a = await site("Selam");
    const b = await site("Second");
    const other = await site("Bob's", "bob");
    await orders.place(order(other.id));
    await handleUpdate(deps, msg("/order A-0001 confirm"));
    expect(last()).toContain("There's no order A-0001 on your sites");
    expect((await orders.get("bob", other.id, 1))!.order.status).toBe("placed");
    await orders.place(order(b.id));
    // With Second chosen, confirming works there and names it.
    await tg.setActiveProject("alice", b.id);
    await handleUpdate(deps, msg("/order A-0001 confirm"));
    expect(last()).toBe("Confirmed A-0001 on “Second”. The customer sees it on their order page.");
    expect((await orders.get("alice", b.id, 1))!.order.status).toBe("confirmed");
    // On another of the owner's sites: shown, never changed from here.
    const third = await site("Third");
    await tg.setActiveProject("alice", third.id);
    await handleUpdate(deps, msg("/order A-0001"));
    expect(last()).toContain("<b>A-0001</b> · confirmed · Second");
    await handleUpdate(deps, msg("/order A-0001 cancel yes"));
    expect(last()).toBe("Order A-0001 is on “Second”, not on the site you chose. To change it, choose that site with /sites first, then send it again.");
    expect((await orders.get("alice", b.id, 1))!.order.status).toBe("confirmed");
    // A-0001 on both Selam and Second, and the chosen site (the newest, Third) has none.
    await orders.place(order(a.id));
    await handleUpdate(deps, msg("/order A-0001"));
    expect(last()).toContain("on more than one of your sites");
    await handleUpdate(deps, msg("/order A-0001 sideways"));
    expect(last()).toContain("Send it like this");
  });

  it("ask for 'yes' before confirming an order whose transaction ID is on another order", async () => {
    const p = await site("Selam");
    const t1 = newOrderToken();
    const t2 = newOrderToken();
    const o1 = await orders.place({ ...order(p.id), tokenHash: t1.hash });
    const o2 = await orders.place({ ...order(p.id), tokenHash: t2.hash });
    await orders.claim(p.id, o1.seq, t1.hash, "FT24123ABC12", "cbe");
    await orders.claim(p.id, o2.seq, t2.hash, "FT24123ABC12", "cbe");
    await handleUpdate(deps, msg("/order A-0002"));
    expect(last()).toContain("already used on A-0001");
    await handleUpdate(deps, msg("/order A-0002 confirm"));
    expect(last()).toContain("<code>/order A-0002 confirm yes</code>");
    expect((await orders.get("alice", p.id, 2))!.order.status).toBe("payment_claimed");
    await handleUpdate(deps, msg("/order A-0002 confirm yes"));
    expect(last()).toBe("Confirmed A-0002 on “Selam”. The customer sees it on their order page.");
  });
});
