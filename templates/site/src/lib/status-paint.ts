import type { Lang } from "./types";

/*
 * Locked. The order and booking pages' status, written into the prerendered page by the page's
 * early script (`order-early.js` / `booking-early.js`, made by entry-server) as soon as the
 * answer arrives, before the page's own script has loaded: the status is the page's largest
 * text, so the page no longer waits for its script to show it. The page's script then takes over
 * the same place (components/Order.tsx, components/Booking.tsx) and draws the full page.
 *
 * entry-server writes these functions' own source into the early script, so each one uses only
 * its arguments and the DOM: no imports, nothing from this module. The page draws its status
 * with the same functions (OrderTrack, MyBooking), so both always say the same thing.
 */

type Say = { en?: string; am?: string } | undefined;

/**
 * The answer the page's early script already read (`window.__gojoOrder.d` / `__gojoBooking.d`),
 * for this order or booking number, if it has: the page's live part starts from it. (Not written
 * into the early script; it lives here so the page script that every visitor loads doesn't carry it.)
 */
export function earlyAnswer<T extends { number: string }>(started: "__gojoOrder" | "__gojoBooking", number: string): T | undefined {
  const s = (window as unknown as Record<string, { n?: string; d?: T } | undefined>)[started];
  return s?.n === number && s.d?.number === number ? s.d : undefined;
}

/** What an order's status says it needs from the page. */
export interface OrderStatusData {
  number: string;
  status: "placed" | "payment_claimed" | "confirmed" | "paid" | "ready" | "delivered" | "cancelled";
  next: "pay" | "wait_confirm" | "wait" | "preparing" | "ready" | "done" | "cancelled";
  currency: string;
  totalMinor: number;
  method: "pickup" | "delivery";
  txRef: string | null;
  pay: { kind: string; name?: Say; account: string; holder: Say }[];
}

/** The order page's words the status needs (components/OrderTrack.tsx). */
export interface OrderStatusWords {
  order: string;
  steps: readonly string[];
  stepsNoPay: readonly string[];
  progress: string;
  pay: string;
  payMany: string;
  wait: string;
  wait_confirm: string;
  preparing: string;
  preparingNoPay: string;
  readyPickup: string;
  readyDelivery: string;
  done: string;
  cancelled: string;
  payTo: string;
  holder: string;
  kinds: Record<string, string>;
}

/** What the order page says comes next (also read out after a refresh). `price` is lib/i18n's formatPrice. */
export function orderNextText(o: OrderStatusData, w: OrderStatusWords, lang: Lang, price: (p: { amountMinor: number; currency: "ETB" }, lang: Lang) => string): string {
  const say = (t: Say) => (t && (t[lang] || t.en || t.am)) || "";
  const total = price({ amountMinor: o.totalMinor, currency: o.currency as "ETB" }, lang);
  if (o.next === "pay") return o.pay.length === 1 ? w.pay.replace("{total}", () => total).replace("{holder}", () => say(o.pay[0]!.holder)) : w.payMany.replace("{total}", () => total);
  if (o.next === "wait_confirm") return w.wait_confirm.replace("{ref}", () => o.txRef ?? "");
  if (o.next === "ready") return o.method === "delivery" ? w.readyDelivery : w.readyPickup;
  if (o.next === "preparing" && !o.txRef) return w.preparingNoPay;
  return w[o.next];
}

/** A payment account's name on the page: the shop's own name for it, else its kind ("Telebirr"). */
export function accountLabel(a: OrderStatusData["pay"][number], w: Pick<OrderStatusWords, "kinds">, lang: Lang): string {
  return (a.name && (a.name[lang] || a.name.en || a.name.am)) || w.kinds[a.kind] || w.kinds.other || "";
}

/**
 * The progress steps: their labels and how far along the order is (-1 when cancelled). Shops paid
 * on delivery or in person have no payment step.
 */
export function orderSteps(o: OrderStatusData, w: OrderStatusWords): { labels: readonly string[]; step: number } {
  const noPay = o.pay.length === 0 && !o.txRef;
  const step = (noPay ? { placed: 0, payment_claimed: 0, confirmed: 1, paid: 1, ready: 2, delivered: 3, cancelled: -1 } : { placed: 0, payment_claimed: 1, confirmed: 2, paid: 2, ready: 3, delivered: 4, cancelled: -1 })[o.status];
  return { labels: noPay ? w.stepsNoPay : w.steps, step };
}

/**
 * Writes the order's status into the prerendered order page: its number in the heading, the
 * steps and what comes next, in the place the page's skeleton keeps (`[data-early]`, which the
 * page's script never fills itself). Does nothing once the page's script has taken over.
 */
export function paintOrder(
  doc: Document,
  o: OrderStatusData,
  w: OrderStatusWords,
  lang: Lang,
  steps: typeof orderSteps,
  next: typeof orderNextText,
  price: (p: { amountMinor: number; currency: "ETB" }, lang: Lang) => string,
  label: typeof accountLabel,
): boolean {
  const box = doc.querySelector(".order-track [data-early]");
  const h1 = doc.querySelector(".order-track h1");
  if (!box || !h1 || box.childNodes.length) return false;
  const el = (tag: string, cls: string, text?: string) => {
    const e = doc.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  };
  // The heading's own text node, changed in place: the page may already have hydrated and still
  // hold it (replacing it would leave the page drawing into a node no longer on screen).
  const heading = h1.firstChild?.nodeType === 3 && h1.childNodes.length === 1 ? h1.firstChild : null;
  if (heading) heading.nodeValue = w.order.replace("{number}", () => o.number);
  else h1.textContent = w.order.replace("{number}", () => o.number);
  h1.classList.add("tabular-nums");
  const s = steps(o, w);
  if (o.status !== "cancelled") {
    const ol = el("ol", "order-steps");
    ol.setAttribute("aria-label", w.progress);
    s.labels.forEach((label, i) => {
      const li = el("li", "", label);
      if (i < s.step || (i === s.step && i === s.labels.length - 1)) li.setAttribute("data-done", "");
      if (i === s.step) li.setAttribute("aria-current", "step");
      ol.appendChild(li);
    });
    box.appendChild(ol);
  }
  const say = el("div", "order-next");
  say.appendChild(el("p", "order-next-text font-semibold", next(o, w, lang, price)));
  // The accounts that text points to (the page adds a Copy button to each when it takes over).
  if (o.next === "pay" && o.pay.length) {
    const ul = el("ul", "order-accounts");
    ul.setAttribute("aria-label", w.payTo);
    for (const a of o.pay) {
      const li = el("li", "");
      const span = el("span", "min-w-0 flex-1");
      span.appendChild(el("span", "block text-sm text-muted", label(a, w, lang)));
      span.appendChild(el("span", "block font-semibold tabular-nums [overflow-wrap:anywhere]", a.account));
      const holder = (a.holder && (a.holder[lang] || a.holder.en || a.holder.am)) || "";
      span.appendChild(el("span", "block text-sm", w.holder.replace("{name}", () => holder)));
      li.appendChild(span);
      ul.appendChild(li);
    }
    say.appendChild(ul);
  }
  box.appendChild(say);
  box.removeAttribute("aria-hidden");
  box.className = "order-track-early";
  return true;
}

/** What a booking's status says it needs from the page. */
export interface BookingStatusData {
  number: string;
  status: "requested" | "confirmed" | "done" | "no_show" | "cancelled" | "expired";
  cancelledBy: "owner" | "customer" | null;
  expiresAt: string | null;
}

/** The booking page's words the status needs (lib/booking-page-text.ts). */
export interface BookingStatusWords {
  booking: string;
  expiry: string;
  status: Record<BookingStatusData["status"], string>;
  next: Record<Exclude<BookingStatusData["status"], "cancelled"> | "cancelledOwner" | "cancelledCustomer", string>;
}

/** What the booking page says about the booking now ({business} is the site's name). */
export function bookingNextText(b: BookingStatusData, w: BookingStatusWords, business: string): string {
  const next = b.status === "cancelled" ? (b.cancelledBy === "customer" ? w.next.cancelledCustomer : w.next.cancelledOwner) : w.next[b.status];
  return next.replace(/\{business\}/g, () => business);
}

/**
 * A moment as Addis Ababa reads it, for when an unconfirmed request lapses: "Saturday 5 December,
 * 6:00 PM", in Amharic the Ethiopian clock first ("ቅዳሜ፣ 5 ዲሴምበር, ከምሽቱ 12 ሰዓት (6:00 PM)"). The same
 * as lib/booking-time's addisMoment (tested), written on its own for the early script.
 */
export function addisMomentText(iso: string, lang: Lang): string {
  const d = new Date(Date.parse(iso) + 180 * 60000);
  const h = d.getUTCHours();
  const m = d.getUTCMinutes();
  const day = new Intl.DateTimeFormat(lang === "am" ? "am-ET" : "en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 12));
  const standard = `${h % 12 === 0 ? 12 : h % 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
  if (lang !== "am") return `${day}, ${standard}`;
  const part = h >= 6 && h < 12 ? "ከጠዋቱ" : h >= 12 && h < 18 ? "ከቀኑ" : h >= 18 ? "ከምሽቱ" : "ከሌሊቱ";
  const eh = (((h - 6) % 12) + 12) % 12 || 12;
  const after = m === 0 ? "" : m === 30 ? " ተኩል" : ` ከ${m}`;
  return `${day}, ${part} ${eh} ሰዓት${after} (${standard})`;
}

/** What the booking page says about an unconfirmed request's hold (none otherwise). */
export function bookingExpiryText(b: BookingStatusData, w: BookingStatusWords, lang: Lang, moment: typeof addisMomentText): string | null {
  return b.status === "requested" && b.expiresAt ? w.expiry.replace("{when}", () => moment(b.expiresAt!, lang)) : null;
}

/** The booking page's counterpart of paintOrder: the number, the status and what it means. */
export function paintBooking(
  doc: Document,
  b: BookingStatusData,
  w: BookingStatusWords,
  lang: Lang,
  business: string,
  next: typeof bookingNextText,
  expiry: typeof bookingExpiryText,
  moment: typeof addisMomentText,
): boolean {
  const box = doc.querySelector(".booking-track [data-early]");
  const h1 = doc.querySelector(".booking-track h1");
  if (!box || !h1 || box.childNodes.length) return false;
  const el = (tag: string, cls: string, text: string) => {
    const e = doc.createElement(tag);
    e.className = cls;
    e.textContent = text;
    return e;
  };
  // The heading's own text node, changed in place: the page may already have hydrated and still
  // hold it (replacing it would leave the page drawing into a node no longer on screen).
  const heading = h1.firstChild?.nodeType === 3 && h1.childNodes.length === 1 ? h1.firstChild : null;
  if (heading) heading.nodeValue = w.booking.replace("{number}", () => b.number);
  else h1.textContent = w.booking.replace("{number}", () => b.number);
  h1.classList.add("tabular-nums");
  const status = el("p", "booking-status", w.status[b.status]);
  status.setAttribute("data-status", b.status);
  box.appendChild(status);
  const say = doc.createElement("div");
  say.className = "booking-next";
  say.appendChild(el("p", "booking-next-text font-semibold", next(b, w, business)));
  const lapse = expiry(b, w, lang, moment);
  if (lapse) say.appendChild(el("p", "", lapse));
  box.appendChild(say);
  box.removeAttribute("aria-hidden");
  box.className = "booking-track-early";
  return true;
}
