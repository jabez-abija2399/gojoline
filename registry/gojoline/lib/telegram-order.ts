/**
 * An order written out for Telegram or WhatsApp: the buyer taps once and sends it to the shop.
 * Amounts are in minor units (cents, santim) so totals never drift. From Gojoline, MIT licence.
 */

export type OrderLine = { name: string; quantity: number; unitMinor: number };

/** "1,250 Birr" / "1,250 ብር" from minor units of ETB (or another currency code). */
export function formatMoney(minor: number, lang: "am" | "en" = "en", currency = "ETB"): string {
  const whole = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 }).format(minor / 100);
  if (currency !== "ETB") return `${whole} ${currency}`;
  return lang === "am" ? `${whole} ብር` : `${whole} Birr`;
}

/** Lines that count: a whole, positive quantity and a whole, non-negative price (anything else is dropped). */
export function validLines(lines: OrderLine[]): OrderLine[] {
  return lines.filter((l) => Number.isInteger(l.quantity) && l.quantity > 0 && Number.isInteger(l.unitMinor) && l.unitMinor >= 0);
}

/** The message: a greeting, one line per item, the total, and an optional note. */
export function orderMessage(lines: OrderLine[], opts: { shop: string; lang?: "am" | "en"; currency?: string; note?: string }): string {
  const lang = opts.lang ?? "en";
  // The total is the sum of exactly the lines shown: a hidden negative line can't lower it.
  const shown = validLines(lines);
  const total = shown.reduce((sum, l) => sum + l.quantity * l.unitMinor, 0);
  const head = lang === "am" ? `ሰላም ${opts.shop}! ማዘዝ የምፈልገው፦` : `Hello ${opts.shop}! I'd like to order:`;
  const items = shown.map((l) => `• ${l.quantity} × ${l.name} (${formatMoney(l.quantity * l.unitMinor, lang, opts.currency)})`);
  const sum = lang === "am" ? `ጠቅላላ፦ ${formatMoney(total, lang, opts.currency)}` : `Total: ${formatMoney(total, lang, opts.currency)}`;
  return [head, ...items, sum, ...(opts.note?.trim() ? [opts.note.trim()] : [])].join("\n");
}

/** A Telegram username, written with or without "@" or as a t.me link → its bare form, or null. */
export function telegramUsername(value: string): string | null {
  const name = value.trim().replace(/^https?:\/\/t\.me\//, "").replace(/^@/, "");
  return /^[A-Za-z][A-Za-z0-9_]{4,31}$/.test(name) ? name : null;
}

/** Links that open the chat with the message ready to send. */
export function orderLinks(message: string, to: { telegram?: string; whatsapp?: string }): { telegram?: string; whatsapp?: string } {
  const text = encodeURIComponent(message);
  const tg = to.telegram ? telegramUsername(to.telegram) : null;
  const wa = to.whatsapp?.replace(/\D/g, "");
  return {
    ...(tg ? { telegram: `https://t.me/${tg}?text=${text}` } : {}),
    ...(wa && wa.length >= 9 ? { whatsapp: `https://wa.me/${wa}?text=${text}` } : {}),
  };
}
