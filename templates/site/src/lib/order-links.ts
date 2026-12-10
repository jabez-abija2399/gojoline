import type { Site } from "./types";
import { linkableTelegram } from "./example-contacts";

/*
 * Where an order or a receipt can go. Its own small file: the payment section needs it on the
 * page, while the order message (./order-message.ts) loads only with the basket sheet.
 */

const digits = (v: string) => v.replace(/[^\d]/g, "");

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
