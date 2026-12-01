import { describe, expect, it } from "vitest";
import type { PublicSite } from "@/lib/cloud/types";
import { MemoryRateLimiter } from "@/lib/rate-limit";
import { orderAlerts } from "./alerts";
import { MemoryOrderStore } from "./memory-store";
import { newOrderToken } from "./token";

const site: PublicSite = { siteId: "s", projectId: "p", ownerId: "alice", siteKey: "k", status: "published", url: null, customDomain: null, offline: false };

async function setup(telegramNotify: boolean) {
  const store = new MemoryOrderStore(async () => "alice");
  const sent: { event: string; number: string; usedOn?: string[] }[] = [];
  const alert = orderAlerts({ store, limiter: new MemoryRateLimiter(), entitlements: async () => ({ telegramNotify }), send: async (event, o, _s, extra) => void sent.push({ event, number: o.number, ...(extra ? { usedOn: extra.usedOn } : {}) }) });
  const claimed = async (ref: string) => {
    const t = newOrderToken();
    const o = await store.place({ projectId: "p", tokenHash: t.hash, lines: [], currency: "ETB", totalMinor: 100, lang: "en", contact: { method: "pickup", name: "A", phone: "0911", address: null, note: null } });
    const r = await store.claim("p", o.seq, t.hash, ref, "cbe");
    if (!r.ok) throw new Error("claim");
    return { order: r.order, token: t };
  };
  return { store, sent, alert, claimed };
}

describe("order alerts", () => {
  it("go only to owners whose plan has Telegram alerts", async () => {
    const off = await setup(false);
    const { order } = await off.claimed("FT1111111");
    await off.alert("placed", order, site);
    await off.alert("claimed", order, site);
    expect(off.sent).toEqual([]);
  });

  it("send one claim alert per order every ten minutes, naming other orders with the same ID", async () => {
    const { sent, alert, claimed, store } = await setup(true);
    const a = await claimed("FT1111111");
    await alert("placed", a.order, site);
    await alert("claimed", a.order, site);
    // A correction within ten minutes: no second alert.
    const again = await store.claim("p", a.order.seq, a.token.hash, "FT2222222", "cbe");
    if (!again.ok) throw new Error("claim");
    await alert("claimed", again.order, site);
    const b = await claimed("FT2222222");
    await alert("claimed", b.order, site);
    expect(sent).toEqual([
      { event: "placed", number: "A-0001" },
      { event: "claimed", number: "A-0001", usedOn: [] },
      { event: "claimed", number: "A-0002", usedOn: ["A-0001"] },
    ]);
  });
});
