import { itemPrice } from "@/lib/availability/price";
import { formatBookingNumber, parseBookingNumber } from "@/lib/bookings/number";
import { HOLDING, type OwnerBookingAction } from "@/lib/bookings/status";
import type { AgendaSite, Booking, BookingStore } from "@/lib/bookings/types";
import type { PublicSite } from "@/lib/cloud/types";
import type { ProjectStore } from "@/lib/projects/types";
import type { RateLimiter } from "@/lib/rate-limit";
import { formatDay, formatTime, toMin } from "@/templates/site/src/lib/booking-time";
import { bookingBotText } from "./booking-messages";
import { escapeHtml, type TelegramClient } from "./client";
import { botText, fill } from "./messages";
import type { TelegramStore } from "./store";

type Lang = "en" | "am";
const cut = (v: string, n: number) => escapeHtml(Array.from(v).slice(0, n).join(""));
const when = (b: Booking, lang: Lang) => `${formatDay(b.date, lang)}, ${formatTime(toMin(b.time), lang)}`;
const serviceName = (b: Booking, lang: Lang) => cut(b.service.name[lang] || b.service.name.en || b.service.name.am || b.service.key, 60);

/** The booking as the owner reads it in Telegram. */
export function bookingSummary(b: Booking, lang: Lang): string {
  const t = bookingBotText[lang];
  const out = [`${t.when}: <b>${when(b, lang)}</b>`, `${t.service}: ${serviceName(b, lang)}${b.service.price ? ` · ${itemPrice(b.service.price, lang)}` : ""}`];
  if (b.people > 1) out.push(`${t.people}: ${b.people}`);
  if (b.name) out.push(`${t.name}: ${cut(b.name, 80)}`);
  if (b.phone) out.push(`${t.phone}: ${cut(b.phone, 30)}`);
  if (b.note) out.push(`${t.note}: ${cut(b.note, 300)}`);
  return out.join("\n");
}

export function newBookingAlert(b: Booking, site: string, lang: Lang): string {
  const t = bookingBotText[lang];
  return [`<b>${fill(t.newRequest, { number: b.number, site: cut(site || "—", 60) })}</b>`, bookingSummary(b, lang), "", fill(t.commands, { number: b.number })].join("\n");
}

export function cancelledAlert(b: Booking, site: string, lang: Lang): string {
  return [fill(bookingBotText[lang].customerCancelled, { number: b.number, site: cut(site || "—", 60) }), bookingSummary(b, lang)].join("\n");
}

/** The morning digest of one site's day: every booking in time order, and how many still wait. */
export function digestText(site: string, day: AgendaSite, lang: Lang): string {
  const t = bookingBotText[lang];
  const head = day.total === 1 ? fill(t.digestOne, { site: cut(site || "—", 60) }) : fill(t.digest, { site: cut(site || "—", 60), n: String(day.total) });
  const rows = day.bookings.map((b) => `<code>${b.number}</code> · ${formatTime(toMin(b.time), lang)} · ${serviceName(b, lang)}${b.name ? ` · ${cut(b.name, 40)}` : ""} · ${t.status[b.status]}`);
  const more = day.total - day.bookings.length;
  return [`<b>${head}</b>`, ...rows, ...(more > 0 ? [fill(t.digestMore, { n: String(more) })] : []), ...(day.waiting ? ["", fill(t.digestToConfirm, { n: String(day.waiting) })] : [])].join("\n");
}

/** Many requests in an hour: one alert, with what the owner can do about a flood. */
export function burstAlert(b: Booking, site: string, lang: Lang): string {
  return fill(bookingBotText[lang].burst, { site: cut(site || "—", 60), number: b.number });
}

/** Sends new requests and customers' cancels to the owner's linked chat (on plans with Telegram alerts). */
export class TelegramBookingNotifier {
  constructor(
    private store: TelegramStore,
    private client: TelegramClient,
    private projects: Pick<ProjectStore, "getProject">,
  ) {}

  async notify(event: "requested" | "cancelled" | "burst", booking: Booking, site: PublicSite): Promise<void> {
    const link = await this.store.byUser(site.ownerId);
    if (!link) return;
    const name = (await this.projects.getProject(site.ownerId, site.projectId))?.name ?? "";
    const html = event === "requested" ? newBookingAlert(booking, name, link.locale) : event === "burst" ? burstAlert(booking, name, link.locale) : cancelledAlert(booking, name, link.locale);
    await this.client.sendMessage(link.chatId, html);
  }
}

const ACTIONS: Record<string, OwnerBookingAction> = { confirm: "confirm", ok: "confirm", cancel: "cancel", done: "done", noshow: "no_show", "no-show": "no_show", missed: "no_show" };

/**
 * "/bookings" lists the coming bookings of the chosen site; "/booking B-0003" shows one; "/booking
 * B-0003 confirm" (cancel, done, noshow) moves it on, on the chosen site only; cancel asks for "yes".
 */
export async function bookingCommand(
  deps: { bookings: BookingStore; limiter: RateLimiter },
  owner: { userId: string; locale: Lang },
  sites: { active: { id: string; name: string }; all: { id: string; name: string }[] },
  command: "bookings" | "booking",
  args: string,
  now = Date.now(),
): Promise<string> {
  const t = bookingBotText[owner.locale];
  const lang = owner.locale;
  if (command === "bookings") {
    const site = cut(sites.active.name || "—", 60);
    await deps.bookings.expire(new Date(now), sites.active.id, 200);
    const list = await deps.bookings.list(owner.userId, sites.active.id, { statuses: HOLDING, from: new Date(now), limit: 15 });
    if (!list.length) return fill(t.listEmpty, { site });
    const rows = list.map((b) => `<code>${b.number}</code> · ${when(b, lang)} · ${serviceName(b, lang)} · ${t.status[b.status]}${b.name ? ` · ${cut(b.name, 40)}` : ""}`);
    return [fill(t.list, { site }), ...rows, "", t.listHelp].join("\n");
  }
  const words = args.trim().split(/\s+/).filter(Boolean);
  const seq = parseBookingNumber(words[0] ?? "");
  if (!seq) return t.bad;
  const number = formatBookingNumber(seq);
  const word = words[1]?.toLowerCase();
  const action = word ? ACTIONS[word] : undefined;
  if (word && !action) return t.bad;

  const found = await deps.bookings.findProjects(owner.userId, seq);
  const projectId = found.includes(sites.active.id) ? sites.active.id : found.length === 1 ? found[0]! : null;
  if (!projectId) return fill(found.length ? t.which : t.notFound, { number });
  const siteName = cut(sites.all.find((s) => s.id === projectId)?.name || "—", 60);
  if (!action) {
    const got = await deps.bookings.get(owner.userId, projectId, seq);
    if (!got) return fill(t.notFound, { number });
    return [`<b>${number}</b> · ${t.status[got.booking.status]} · ${siteName}`, bookingSummary(got.booking, lang), "", fill(t.commands, { number })].join("\n");
  }
  // Changing a booking only on the chosen site: a number typed for one site never moves another's.
  if (projectId !== sites.active.id) return fill(t.otherSite, { number, site: siteName });
  const yes = words[2]?.toLowerCase() === "yes" || words[2] === "አዎ";
  // "cancel all": every open request from this booking's phone (a flood from one number).
  if (action === "cancel" && words[2]?.toLowerCase() === "all") {
    if (!(await deps.limiter.hit(`bookings:o:${owner.userId}`, 300, 3_600_000)).allowed) return botText[lang].tooMany;
    const got = await deps.bookings.get(owner.userId, projectId, seq);
    const phone = got?.booking.phone ? got.booking.phone.replace(/\D/g, "").slice(-9) : "";
    if (!phone) return fill(t.notFound, { number });
    const n = await deps.bookings.cancelRequestsFromPhone(owner.userId, projectId, phone);
    return fill(t.cancelledAll, { n: String(n), site: siteName });
  }
  if (action === "cancel" && !yes) return fill(t.cancelAsk, { number });
  if (!(await deps.limiter.hit(`bookings:o:${owner.userId}`, 300, 3_600_000)).allowed) return botText[lang].tooMany;
  const r = await deps.bookings.act(owner.userId, projectId, seq, action);
  if (r.ok) return fill(t.done[action], { number, site: siteName });
  if (r.error === "not_found") return fill(t.notFound, { number });
  return fill(t.wrongStatus, { number, site: siteName, status: r.status ? t.status[r.status] : "—" });
}
