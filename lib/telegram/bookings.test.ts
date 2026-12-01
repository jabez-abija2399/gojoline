import { beforeEach, describe, expect, it } from "vitest";
import { sendMorningDigests, bookingAlerts } from "@/lib/bookings/alerts";
import { MemoryBookingStore } from "@/lib/bookings/memory-store";
import type { Booking, PlaceBooking } from "@/lib/bookings/types";
import { newSecret } from "@/lib/cloud/secret-token";
import { MemoryProjectStore } from "@/lib/projects/memory-store";
import { MemoryRateLimiter } from "@/lib/rate-limit";
import { addisToUtc } from "@/templates/site/src/lib/booking-time";
import { handleUpdate, type BotDeps } from "./bot";
import { digestText, newBookingAlert } from "./bookings";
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
const place = (projectId: string, over: Partial<PlaceBooking> = {}): Promise<Booking | null> =>
  bookings.place({ projectId, tokenHash: newSecret("gojo-booking").hash, service: { key: "haircut", name: { en: "Haircut", am: "ጸጉር ቆረጣ" }, durationMin: 30, price: { amountMinor: 30000, currency: "ETB" } }, date: DAY, startMin: 15 * 60, people: 1, capacity: 3, lang: "en", contact: { name: "Abebe <b>", phone: "0911223344", note: null }, ...over });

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
    const alerts = (on: boolean) => bookingAlerts({ entitlements: async () => ({ telegramNotify: on }), send: async (e) => void sent.push(e) });
    const p = await projects.createProject("alice", { name: "Selam", locale: "en" });
    const b = (await place(p.id))!;
    const s = { siteId: "s", projectId: p.id, ownerId: "alice", siteKey: "k", status: "published", url: null, customDomain: null, offline: false };
    await alerts(false)("requested", b, s);
    await alerts(true)("cancelled", b, s);
    expect(sent).toEqual(["cancelled"]);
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

describe("morning digest", () => {
  it("sends each owner today's bookings once, only in the morning, only on plans with alerts", async () => {
    const p = await projects.createProject("alice", { name: "Selam", locale: "en" });
    const q = await projects.createProject("bob", { name: "Bob's", locale: "en" });
    await place(p.id, { startMin: 10 * 60 });
    const b2 = (await place(p.id, { startMin: 9 * 60 }))!;
    await bookings.act("alice", p.id, b2.seq, "confirm");
    await place(q.id);
    const sent: { chat: string; html: string }[] = [];
    const limiter = new MemoryRateLimiter();
    const run = (at: number) =>
      sendMorningDigests(
        {
          store: bookings,
          entitlements: async (u) => ({ telegramNotify: u === "alice" }),
          chat: async (u) => (u === "alice" ? { chatId: "42", locale: "en" } : { chatId: "7", locale: "en" }),
          siteName: async (_o, id) => (id === p.id ? "Selam" : "Bob's"),
          once: async (key) => (await limiter.hit(key, 1, 86_400_000)).allowed,
          send: async (chat, html) => void sent.push({ chat, html }),
          text: digestText,
        },
        at,
      );
    expect(await run(addisToUtc(DAY, 20))).toBe(0);
    expect(await run(addisToUtc(DAY, 6 * 60 + 40))).toBe(1);
    expect(await run(addisToUtc(DAY, 7 * 60))).toBe(0);
    expect(sent).toHaveLength(1);
    expect(sent[0]!.chat).toBe("42");
    // In time order, with what still needs confirming.
    expect(sent[0]!.html).toContain("Today on “Selam”: 2 bookings");
    expect(sent[0]!.html.indexOf("9:00 AM")).toBeLessThan(sent[0]!.html.indexOf("10:00 AM"));
    expect(sent[0]!.html).toContain("1 still to confirm");
  });
});
