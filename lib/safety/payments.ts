import { normalizeText } from "./guard";

/** A payment account a site shows ("How to pay"): where visitors send money. */
export interface PayAccount {
  kind: string;
  name: string;
  holder: string;
  account: string;
}

type Text = Record<string, string> | undefined;
const words = (t: Text) => normalizeText(Object.values(t ?? {}).join(" / "));

function parse(siteJson: string): { siteName: string; headings: string[]; accounts: PayAccount[] } {
  try {
    const site = JSON.parse(siteJson) as { name?: Text; pages?: { sections?: { type?: string; heading?: Text; methods?: { kind?: string; name?: Text; holder?: Text; account?: string }[] }[] }[] };
    const pays = (site.pages ?? []).flatMap((p) => p.sections ?? []).filter((s) => s.type === "pay");
    return {
      siteName: words(site.name),
      headings: pays.map((s) => words(s.heading)),
      accounts: pays.flatMap((s) => s.methods ?? []).map((m) => ({ kind: String(m.kind ?? ""), name: words(m.name), holder: words(m.holder), account: (m.account ?? "").replace(/\D/g, "") })),
    };
  } catch {
    return { siteName: "", headings: [], accounts: [] };
  }
}

export function payAccounts(siteJson: string): PayAccount[] {
  return parse(siteJson).accounts;
}

/**
 * The pay details, labelled, for the AI check: it then sees who collects the money and for
 * what site, not a loose list of words.
 */
export function paymentContext(siteJson: string): string {
  const { siteName, accounts } = parse(siteJson);
  if (!accounts.length) return "";
  const lines = accounts.map((a) => `- ${a.kind}${a.name ? ` (${a.name})` : ""}: holder "${a.holder}", account ${a.account}`);
  return [`PAYMENT ACCOUNTS where visitors of the site "${siteName}" are asked to send money:`, ...lines].join("\n");
}

/**
 * Banks, telecoms, airlines and public bodies whose name on a site that collects money is
 * almost always a fraud (fake ticket office, fees, DV lottery). Narrow on purpose: an
 * ordinary café, shop or church never matches.
 */
const PROTECTED =
  /\b(telebirr|cbe\s?birr|commercial\s+bank\s+of\s+ethiopia|national\s+bank|awash\s+bank|dashen\s+bank|bank\s+of\s+abyssinia|ethio\s?telecom|safaricom|m-?pesa|ethiopian\s+airlines|ministry|embassy|consulate|immigration|passport\s+office|dv\s?lottery|diversity\s+visa|green\s+card\s+lottery|revenue|customs|erca|ethiopian\s+electric|eeu|eep|university\s+fees?)\b/i;
// Ge'ez letters are not "word" characters to \b, so Amharic names match without it.
const PROTECTED_AM = /ኢትዮ\s?ቴሌኮም|ቴሌብር|የኢትዮጵያ\s?ንግድ\s?ባንክ|የኢትዮጵያ\s?አየር\s?መንገድ|ሚኒስቴር|ኤምባሲ|ኢሚግሬሽን|ገቢዎች|ጉምሩክ/;

/** True when a site that collects money uses a protected name as its name, payee or heading. */
export function payImpersonation(siteJson: string): boolean {
  const { siteName, headings, accounts } = parse(siteJson);
  if (!accounts.length) return false;
  return [siteName, ...headings, ...accounts.flatMap((a) => [a.holder, a.name])].some((t) => PROTECTED.test(t) || PROTECTED_AM.test(t));
}

/** Accounts on the new version that the live one didn't have (a changed or added payee), or []. */
export function newPayees(liveJson: string | null, nextJson: string): PayAccount[] {
  const before = new Set(payAccounts(liveJson ?? "{}").map((a) => `${a.kind}:${a.account}`));
  return payAccounts(nextJson).filter((a) => !before.has(`${a.kind}:${a.account}`));
}
