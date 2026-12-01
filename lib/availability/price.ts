/** A price as the site shows it ("40 Birr", "40 ብር", "$12"): same as the template's formatPrice (a test keeps them equal). */
export function itemPrice(price: { amountMinor: number; currency: string }, lang: "en" | "am"): string {
  const major = price.amountMinor / 100;
  const digits = Number.isInteger(major) ? 0 : 2;
  if (price.currency === "ETB") {
    const amount = new Intl.NumberFormat("en-US", { minimumFractionDigits: digits, maximumFractionDigits: 2 }).format(major);
    return lang === "am" ? `${amount} ብር` : `${amount} Birr`;
  }
  return new Intl.NumberFormat("en-US", { style: "currency", currency: price.currency, minimumFractionDigits: digits }).format(major);
}
