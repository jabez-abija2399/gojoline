import { formatPrice } from "./i18n";
import { formatTotals, type OrderDetails, type OrderLine } from "./order";
import type { Lang, Site } from "./types";

/* The message an order sends and where it goes. Loaded with the basket sheet, not the page. */

const words = {
  en: { hello: "Hello {name}! I'd like to order:", total: "Total", pickup: "I'll pick it up.", delivery: "Please deliver to:", from: "Name", note: "Note", sent: "(Sent from your website)" },
  am: { hello: "ሰላም {name}! ማዘዝ የምፈልገው፦", total: "ጠቅላላ", pickup: "መጥቼ እወስዳለሁ።", delivery: "እባክዎ ወደዚህ ያድርሱ፦", from: "ስም", note: "ማስታወሻ", sent: "(ከድረ-ገጽዎ የተላከ)" },
} as const;

/** The message the visitor sends: readable on a phone, with the total and how to get it. */
export function orderMessage(lines: OrderLine[], details: OrderDetails, siteName: string, lang: Lang): string {
  const w = words[lang];
  const out = [w.hello.replace("{name}", siteName)];
  for (const l of lines) out.push(`• ${l.qty} × ${l.name} — ${formatPrice({ ...l.price, amountMinor: l.price.amountMinor * l.qty }, lang)}`);
  out.push(`${w.total}: ${formatTotals(lines, lang)}`);
  out.push("");
  const address = details.address.trim();
  if (details.method === "delivery") out.push(address ? `${w.delivery} ${address}` : w.delivery.replace(/[:፦]$/, ""));
  else out.push(w.pickup);
  if (details.name.trim()) out.push(`${w.from}: ${details.name.trim()}`);
  if (details.note.trim()) out.push(`${w.note}: ${details.note.trim()}`);
  out.push(w.sent);
  return out.join("\n");
}

const digits = (v: string) => v.replace(/[^\d]/g, "");

/** Example handles in the starter sites: someone real may own them, so orders never go there. */
export const EXAMPLE_TELEGRAM = /^@?(yourbusiness|yourchurch|bolebunahouse)$/i;
const EXAMPLE_PHONE = /^\+?251911000000$/;

/** Where an order can go: the owner's Telegram and/or WhatsApp, with the message already typed. */
export function orderLinks(business: Site["business"], message: string): { telegram?: string; whatsapp?: string } {
  const text = encodeURIComponent(message);
  const tg = business.telegram && !EXAMPLE_TELEGRAM.test(business.telegram) ? business.telegram.replace(/^@/, "") : undefined;
  const wa = business.whatsapp && !EXAMPLE_PHONE.test(digits(business.whatsapp)) ? digits(business.whatsapp) : "";
  return {
    ...(tg ? { telegram: `https://t.me/${encodeURIComponent(tg)}?text=${text}` } : {}),
    ...(wa.length >= 9 ? { whatsapp: `https://wa.me/${wa}?text=${text}` } : {}),
  };
}

