import { beforeEach, describe, expect, it } from "vitest";
import { sendMorningDigests, bookingAlerts } from "@/lib/bookings/alerts";
import { MemoryBookingStore } from "@/lib/bookings/memory-store";
import type { Booking, PlaceBooking } from "@/lib/bookings/types";
import { newSecret } from "@/lib/cloud/secret-token";
import { MemoryProjectStore } from "@/lib/projects/memory-store";
import { MemoryRateLimiter } from "@/lib/rate-limit";
import { addisToUtc } from "@/templates/site/src/lib/booking-time";
import { handleUpdate, type BotDeps } from "./bot";
import { burstAlert, digestText, newBookingAlert } from "./bookings";
import { MemoryTelegramClient } from "./client";
import { MemoryTelegramStore } from "./store";

let deps: BotDeps;
let client: MemoryTelegramClient;
let tg: MemoryTelegramStore;
let projects: MemoryProjectStore;
let bookings: MemoryBookingStore;
let n = 0;
const DAY = "2099-03-16";
const msg = (text: string) => ({ update_id: ++n, message: { chat: { id: 42, type: "private" }, from: { username: "abebe" }, text } });
const last = () => client.sent.at(-1)?.html ?? "";
let k = 0;
const place = async (projectId: string, over: Partial<PlaceBooking> = {}): Promise<Booking | null> => {
  k++;
  const r = await bookings.place({ projectId, tokenHash: newSecret("gojo-booking").hash, service: { key: "haircut", name: { en: "Haircut", am: "ጸጉር ቆረጣ" }, durationMin: 30, price: { amountMinor: 30000, currency: "ETB" } }, date: DAY, startMin: 15 * 60, people: 1, capacity: 3, heldCap: 100_000, expiresAt: new Date("2099-03-16T00:00:00Z"), sender: `s${k}`, phoneNorm: String(911000000 + k), maxOpen: 2, lang: "en", contact: { name: "Abebe <b>", phone: "0911223344", note: null }, ...over });
  return r.ok ? r.booking : null;
};

beforeEach(async () => {
  client = new MemoryTelegramClient();
  tg = new MemoryTelegramStore();
  projects = new MemoryProjectStore();
  bookings = new MemoryBookingStore(async (id) => projects.ownerOf(id));
  deps = { store: tg, client, builder: { store: projects } as unknown as BotDeps["builder"], publish: null, limiter: new MemoryRateLimiter(), canEditByTelegram: async () => false, bookings };
  const code = await tg.createLinkCode("alice", "en");
  await handleUpdate(deps, msg(`/start ${code}`));
});

describe("booking alerts", () => {
  it("say when, what and who, with the commands; customer words are escaped; Amharic shows the Ethiopian clock", async () => {
    const p = await projects.createProject("alice", { name: "Selam", locale: "en" });
    const b = (await place(p.id))!;
    const html = newBookingAlert(b, "Selam <Salon>", "en");
    expect(html).toContain("New booking B-0001 on “Selam &lt;Salon&gt;”");
    expect(html).toContain("When: <b>");
    expect(html).toContain("3:00 PM</b>");
    expect(html).toContain("Service: Haircut · 300 Birr");
    expect(html).toContain("Name: Abebe &lt;b&gt;");
    expect(html).toContain("<code>/booking B-0001 confirm</code>");
    expect(newBookingAlert(b, "Selam", "am")).toContain("3:00 PM (9 ሰዓት ከሰዓት)");
  });

  it("go only to owners on plans with Telegram alerts", async () => {
    const sent: string[] = [];
    const limiter = new MemoryRateLimiter();
    const alerts = (on: boolean) => bookingAlerts({ entitlements: async () => ({ telegramNotify: on }), limiter, send: async (e) => void sent.push(e) });
    const p = await projects.createProject("alice", { name: "Selam", locale: "en" });
    const b = (await place(p.id))!;
    const s = { siteId: "s", projectId: p.id, ownerId: "alice", siteKey: "k", status: "published", url: null, customDomain: null, offline: false };
    await alerts(false)("requested", b, s);
    await alerts(true)("cancelled", b, s);
    expect(sent).toEqual(["cancelled"]);
    // More than 5 in an hour: one "many requests" alert, then quiet (PoC: a flood can't flood the owner's chat).
    for (let i = 0; i < 10; i++) await alerts(true)("requested", b, s);
    expect(sent).toEqual(["cancelled", "requested", "requested", "requested", "requested", "burst"]);
    expect(burstAlert(b, "Selam", "en")).toContain("<code>/booking B-0001 cancel all</code>");
  });
});

describe("/bookings and /booking", () => {
  it("list the chosen site's coming bookings and act on them, cancel only with yes", async () => {
    const p = await projects.createProject("alice", { name: "Selam", locale: "en" });
    await place(p.id);
    await handleUpdate(deps, msg("/bookings"));
    expect(last()).toContain("Coming bookings on “Selam”:");
    expect(last()).toContain("<code>B-0001</code>");
    await handleUpdate(deps, msg("/booking B-0001"));
    expect(last()).toContain("<b>B-0001</b> · to confirm · Selam");
    await handleUpdate(deps, msg("/booking b1 confirm"));
    expect(last()).toBe("Confirmed B-0001 on “Selam”. The customer sees it on their booking page.");
    await handleUpdate(deps, msg("/booking B-0001 cancel"));
    expect(last()).toContain("<code>/booking B-0001 cancel yes</code>");
    expect((await bookings.get("alice", p.id, 1))?.booking.status).toBe("confirmed");
    await handleUpdate(deps, msg("/booking B-0001 cancel yes"));
    expect(last()).toContain("is cancelled");
    await handleUpdate(deps, msg("/booking B-0001 done"));
    expect(last()).toContain("is cancelled now, so that can't be done");
    await handleUpdate(deps, msg("/booking B-0009"));
    expect(last()).toContain("There's no booking B-0009");
    await handleUpdate(deps, msg("/booking B-0001 maybe"));
    expect(last()).toContain("Send it like this");
  });

  it("never touch another owner's bookings", async () => {
    const theirs = await projects.createProject("bob", { name: "Bob's", locale: "en" });
    await projects.createProject("alice", { name: "Selam", locale: "en" });
    await place(theirs.id);
    await handleUpdate(deps, msg("/booking B-0001 confirm"));
    expect(last()).toContain("There's no booking B-0001");
    expect((await bookings.get("bob", theirs.id, 1))?.booking.status).toBe("requested");
  });
});

describe("/booking … cancel all", () => {
  it("cancels every open request from that booking's phone, on the chosen site", async () => {
    const p = await projects.createProject("alice", { name: "Selam", locale: "en" });
    await place(p.id, { phoneNorm: "911777888", contact: { name: "X", phone: "0911777888", note: null } });
    await place(p.id, { startMin: 16 * 60, phoneNorm: "911777888", contact: { name: "X", phone: "0911777888", note: null } });
    await place(p.id, { startMin: 17 * 60 });
    await handleUpdate(deps, msg("/booking B-0001 cancel all"));
    expect(last()).toBe("Cancelled 2 open requests from that phone on “Selam”. Their times are free again.");
    expect((await bookings.get("alice", p.id, 3))?.booking.status).toBe("requested");
  });
});

describe("morning digest", () => {
  const run = async (at: number, opts: { fail?: number } = {}) => {
    let failures = opts.fail ?? 0;
    const sent: { chat: string; html: string }[] = [];
    const n = await sendMorningDigests(
      {
        store: bookings,
        entitlements: async (u) => ({ telegramNotify: u === "alice" }),
        chat: async (u) => (u === "alice" ? { chatId: "42", locale: "en" } : { chatId: "7", locale: "en" }),
        siteName: async () => "Selam",
        send: async (chat, html) => {
          if (failures-- > 0) throw new Error("telegram down");
          sent.push({ chat, html });
        },
        text: digestText,
      },
      at,
      1,
    );
    return { n, sent };
  };

  it("sends each site's day once, only in the morning, only on plans with alerts; paged by owner", async () => {
    const p = await projects.createProject("alice", { name: "Selam", locale: "en" });
    const q = await projects.createProject("bob", { name: "Bob's", locale: "en" });
    await place(p.id, { startMin: 10 * 60 });
    const b2 = (await place(p.id, { startMin: 9 * 60 }))!;
    await bookings.act("alice", p.id, b2.seq, "confirm");
    await place(q.id);
    expect((await run(addisToUtc(DAY, 20))).n).toBe(0);
    const first = await run(addisToUtc(DAY, 6 * 60 + 40));
    expect(first.n).toBe(1);
    expect(first.sent[0]!.chat).toBe("42");
    expect(first.sent[0]!.html).toContain("Today on “Selam”: 2 bookings");
    expect(first.sent[0]!.html.indexOf("9:00 AM")).toBeLessThan(first.sent[0]!.html.indexOf("10:00 AM"));
    expect(first.sent[0]!.html).toContain("1 still to confirm");
    expect((await run(addisToUtc(DAY, 7 * 60))).n).toBe(0);
  });

  it("marks a site sent only after its message went (one retry; the next run sends what failed)", async () => {
    const p = await projects.createProject("alice", { name: "Selam", locale: "en" });
    await place(p.id);
    // One failure: the retry sends it.
    expect((await run(addisToUtc(DAY, 6 * 60 + 40), { fail: 1 })).n).toBe(1);
    const q = await projects.createProject("alice", { name: "Second", locale: "en" });
    await place(q.id);
    // Two failures: not marked, so the next hour sends it.
    expect((await run(addisToUtc(DAY, 7 * 60 + 7), { fail: 2 })).n).toBe(0);
    const again = await run(addisToUtc(DAY, 8 * 60 + 7));
    expect(again.n).toBe(1);
  });

  it("lists at most 25 bookings of a site and says how many more", async () => {
    const p = await projects.createProject("alice", { name: "Selam", locale: "en" });
    for (let i = 0; i < 27; i++) await place(p.id, { startMin: 8 * 60 + i * 30, capacity: 50 });
    const { sent } = await run(addisToUtc(DAY, 6 * 60 + 40));
    expect(sent[0]!.html).toContain("Today on “Selam”: 27 bookings");
    expect(sent[0]!.html).toContain("…and 2 more");
  });
});
