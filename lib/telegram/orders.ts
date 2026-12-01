import { itemPrice } from "@/lib/availability/price";
import type { PublicSite } from "@/lib/cloud/types";
import { parseOrderNumber, formatOrderNumber } from "@/lib/orders/number";
import { OPEN, type OrderAction } from "@/lib/orders/status";
import type { Order, OrderStore } from "@/lib/orders/types";
import { ownerAct } from "@/lib/orders/owner";
import type { ProjectStore } from "@/lib/projects/types";
import type { RateLimiter } from "@/lib/rate-limit";
import { escapeHtml, type TelegramClient } from "./client";
import { botText, fill } from "./messages";
import { orderBotText } from "./order-messages";
import type { TelegramStore } from "./store";

type Lang = "en" | "am";
/** Owner and customer words are cut before escaping (escaping can make them longer). */
const cut = (v: string, n: number) => escapeHtml(Array.from(v).slice(0, n).join(""));
const money = (o: Pick<Order, "currency">, amountMinor: number, lang: Lang) => itemPrice({ amountMinor, currency: o.currency }, lang);

/** The order as the owner reads it in Telegram: lines, total, how it goes, who ordered. */
export function orderSummary(o: Order, lang: Lang): string {
  const t = orderBotText[lang];
  const out = o.lines.slice(0, 40).map((l) => `${l.qty} × ${cut(l.name[lang] || l.name.en || l.name.am || l.key, 60)}: ${money(o, l.unitMinor * l.qty, lang)}`);
  out.push(`<b>${t.total}: ${money(o, o.totalMinor, lang)}</b>`);
  out.push(o.method === "delivery" ? `${t.delivery}: ${cut(o.address ?? "", 300)}` : t.pickup);
  if (o.name) out.push(`${t.name}: ${cut(o.name, 80)}`);
  if (o.phone) out.push(`${t.phone}: ${cut(o.phone, 30)}`);
  if (o.note) out.push(`${t.note}: ${cut(o.note, 300)}`);
  if (o.txRef) out.push(fill(t.paidWith, { method: t.methods[o.txMethod ?? "other"], ref: `<code>${cut(o.txRef, 40)}</code>` }));
  return out.join("\n");
}

export function newOrderAlert(o: Order, site: string, lang: Lang): string {
  const t = orderBotText[lang];
  return [`<b>${fill(t.newOrder, { number: o.number, site: cut(site || "—", 60) })}</b>`, orderSummary(o, lang), "", fill(t.commands, { number: o.number })].join("\n");
}

/** A payment claim: the amount owed, the ID, and a warning when the same ID is already on other orders. */
export function claimAlert(o: Order, site: string, lang: Lang, usedOn: string[] = []): string {
  const t = orderBotText[lang];
  return [
    fill(t.claimed, { number: o.number, site: cut(site || "—", 60), method: t.methods[o.txMethod ?? "other"], ref: `<code>${cut(o.txRef ?? "", 40)}</code>`, total: money(o, o.totalMinor, lang) }),
    ...(usedOn.length ? ["", `<b>${fill(t.reused, { numbers: usedOn.slice(0, 5).join(", ") })}</b>`] : []),
    "",
    fill(usedOn.length ? t.commandsReused : t.commands, { number: o.number }),
  ].join("\n");
}

/** Sends new orders and payment claims to the owner's linked chat (on plans with Telegram alerts). */
export class TelegramOrderNotifier {
  constructor(
    private store: TelegramStore,
    private client: TelegramClient,
    private projects: Pick<ProjectStore, "getProject">,
  ) {}

  async notify(event: "placed" | "claimed", order: Order, site: PublicSite, extra?: { usedOn: string[] }): Promise<void> {
    const link = await this.store.byUser(site.ownerId);
    if (!link) return;
    const project = await this.projects.getProject(site.ownerId, site.projectId);
    const name = project?.name ?? "";
    await this.client.sendMessage(link.chatId, event === "placed" ? newOrderAlert(order, name, link.locale) : claimAlert(order, name, link.locale, extra?.usedOn));
  }
}

const ACTIONS: Record<string, OrderAction> = { confirm: "confirm", ok: "confirm", ready: "ready", delivered: "deliver", deliver: "deliver", done: "deliver", cancel: "cancel" };

/**
 * "/orders" lists the open orders of the chosen site; "/order A-0042" shows one; "/order A-0042
 * confirm" (ready, delivered, cancel) moves it on. The number is looked up on the chosen site
 * first, then on the owner's other sites; cancelling asks for "yes". Every plan, like the dashboard.
 */
export async function orderCommand(
  deps: { orders: OrderStore; limiter: RateLimiter },
  owner: { userId: string; locale: Lang },
  sites: { active: { id: string; name: string }; all: { id: string; name: string }[] },
  command: "orders" | "order",
  args: string,
): Promise<string> {
  const t = orderBotText[owner.locale];
  const lang = owner.locale;
  if (command === "orders") {
    const open = await deps.orders.list(owner.userId, sites.active.id, { statuses: OPEN, limit: 15 });
    const site = cut(sites.active.name || "—", 60);
    if (!open.length) return fill(t.listEmpty, { site });
    const lines = open.map((o) => `<code>${o.number}</code> · ${t.status[o.status]} · ${money(o, o.totalMinor, lang)}${o.name ? ` · ${cut(o.name, 40)}` : ""}`);
    return [fill(t.list, { site }), ...lines, "", t.listHelp].join("\n");
  }
  const words = args.trim().split(/\s+/).filter(Boolean);
  const seq = parseOrderNumber(words[0] ?? "");
  if (!seq) return t.bad;
  const number = formatOrderNumber(seq);
  const word = words[1]?.toLowerCase();
  const action = word ? ACTIONS[word] : undefined;
  if (word && !action) return t.bad;

  // Where is it: the chosen site first, else (to look only) the one other site that has this number.
  const found = await deps.orders.findProjects(owner.userId, seq);
  const projectId = found.includes(sites.active.id) ? sites.active.id : found.length === 1 ? found[0]! : null;
  if (!projectId) return fill(found.length ? t.which : t.notFound, { number });
  const siteName = cut(sites.all.find((s) => s.id === projectId)?.name || "—", 60);

  if (!action) {
    const got = await deps.orders.get(owner.userId, projectId, seq);
    if (!got) return fill(t.notFound, { number });
    const usedOn = got.order.txRef ? await deps.orders.refUsedOn(projectId, got.order.txRef, seq) : [];
    return [
      `<b>${number}</b> · ${t.status[got.order.status]} · ${siteName}`,
      orderSummary(got.order, lang),
      ...(usedOn.length ? ["", `<b>${fill(t.reused, { numbers: usedOn.slice(0, 5).join(", ") })}</b>`] : []),
      "",
      fill(t.commands, { number }),
    ].join("\n");
  }
  // Changing an order only on the chosen site: a number typed for one site never moves another's.
  if (projectId !== sites.active.id) return fill(t.otherSite, { number, site: siteName });
  const yes = words[2]?.toLowerCase() === "yes" || words[2] === "አዎ";
  if (action === "cancel" && !yes) return fill(t.cancelAsk, { number });
  if (!(await deps.limiter.hit(`orders:o:${owner.userId}`, 300, 3_600_000)).allowed) return botText[lang].tooMany;
  const r = await ownerAct(deps.orders, owner.userId, projectId, seq, action as "confirm" | "ready" | "deliver" | "cancel", { reusedOk: yes });
  if (r.ok) return fill(t.done[action as keyof typeof t.done], { number, site: siteName });
  if (r.error === "ref_reused") return fill(t.reusedAsk, { number, numbers: r.usedOn.slice(0, 5).join(", ") });
  if (r.error === "not_found") return fill(t.notFound, { number });
  return fill(t.wrongStatus, { number, site: siteName, status: r.status ? t.status[r.status] : "—" });
}
