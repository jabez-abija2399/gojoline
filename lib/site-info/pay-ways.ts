/** The ways to pay a site can show, in the order it shows them (as templates/site/src/lib/pay-ways.ts). */
export const PAY_WAYS = ["telebirr", "cbe", "awash", "dashen", "abyssinia", "bank", "cash", "card"] as const;
export type PayWay = (typeof PAY_WAYS)[number];
