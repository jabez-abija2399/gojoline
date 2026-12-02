import { formatPrice } from "./i18n";
import { formatTotals, type OrderDetails, type OrderLine } from "./order";
import type { Lang, Site } from "./types";
import { EXAMPLE_TELEGRAM, linkableTelegram } from "./example-contacts";

/* The message an order sends and where it goes. Loaded with the basket sheet, not the page. */

const words = {
  en: { hello: "Hello {name}! I'd like to order:", placed: "Hello {name}! I placed order {number} on your website:", total: "Total", pickup: "I'll pick it up.", delivery: "Please deliver to:", from: "Name", phone: "Phone", note: "Note", track: "Order page", sent: "(Sent from your website)" },
  am: { hello: "ሰላም {name}! ማዘዝ የምፈልገው፦", placed: "ሰላም {name}! በድረ-ገጽዎ ትዕዛዝ {number} አስገብቻለሁ፦", total: "ጠቅላላ", pickup: "መጥቼ እወስዳለሁ።", delivery: "እባክዎ ወደዚህ ያድርሱ፦", from: "ስም", phone: "ስልክ", note: "ማስታወሻ", track: "የትዕዛዝ ገጽ", sent: "(ከድረ-ገጽዎ የተላከ)" },
} as const;

/**
 * The message the visitor sends: readable on a phone, with the total and how to get it. An order
 * already placed through the site carries its number and the order page's address (the shop finds
 * the order by its number); its lines must be the server's priced lines, never the browser's.
 */
export function orderMessage(lines: OrderLine[], details: OrderDetails & { phone?: string }, siteName: string, lang: Lang, placed?: { number: string; pageUrl: string }): string {
  const w = words[lang];
  const out = [placed ? w.placed.replace("{name}", () => siteName).replace("{number}", () => placed.number) : w.hello.replace("{name}", () => siteName)];
  for (const l of lines) out.push(`• ${l.qty} × ${l.name} — ${formatPrice({ ...l.price, amountMinor: l.price.amountMinor * l.qty }, lang)}`);
  out.push(`${w.total}: ${formatTotals(lines, lang)}`);
  out.push("");
  const address = details.address.trim();
  if (details.method === "delivery") out.push(address ? `${w.delivery} ${address}` : w.delivery.replace(/[:፦]$/, ""));
  else out.push(w.pickup);
  if (details.name.trim()) out.push(`${w.from}: ${details.name.trim()}`);
  if (details.phone?.trim()) out.push(`${w.phone}: ${details.phone.trim()}`);
  if (details.note.trim()) out.push(`${w.note}: ${details.note.trim()}`);
  // The order page without its secret: the chat is the shop's; the secret link stays with the customer.
  if (placed) out.push(`${w.track}: ${placed.pageUrl}`);
  out.push(w.sent);
  return out.join("\n");
}

const digits = (v: string) => v.replace(/[^\d]/g, "");

// Example handles in the starter sites: someone real may own them, so orders never go there.
export { EXAMPLE_TELEGRAM };
/** The example number as digits: +251 911 000 000, 251911000000 or the local 0911 000 000. */
const EXAMPLE_PHONE = /^(251|0)?911000000$/;

/** Where an order can go: the owner's Telegram and/or WhatsApp, with the message already typed. */
export function orderLinks(business: Site["business"], message: string): { telegram?: string; whatsapp?: string } {
  const text = encodeURIComponent(message);
  const tg = linkableTelegram(business.telegram);
  const wa = business.whatsapp && !EXAMPLE_PHONE.test(digits(business.whatsapp)) ? digits(business.whatsapp) : "";
  return {
    ...(tg ? { telegram: `https://t.me/${encodeURIComponent(tg)}?text=${text}` } : {}),
    ...(wa.length >= 9 ? { whatsapp: `https://wa.me/${wa}?text=${text}` } : {}),
  };
}

