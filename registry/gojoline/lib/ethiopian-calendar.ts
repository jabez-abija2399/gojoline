/**
 * Ethiopian calendar dates, exact and the same on every computer (no Intl calendar support
 * needed): Gregorian → Ethiopian through the Julian day number, Amharic month names, and the
 * usual written forms. From Gojoline (gojoline.afridea.et), MIT licence.
 */

export type EthiopianDateParts = { year: number; month: number; day: number };

/** The 13 Ethiopian months, in Amharic and in the common English spelling. */
export const ETHIOPIAN_MONTHS = {
  am: ["መስከረም", "ጥቅምት", "ኅዳር", "ታኅሣሥ", "ጥር", "የካቲት", "መጋቢት", "ሚያዝያ", "ግንቦት", "ሰኔ", "ሐምሌ", "ነሐሴ", "ጳጉሜ"],
  en: ["Meskerem", "Tikimt", "Hidar", "Tahsas", "Tir", "Yekatit", "Megabit", "Miyazya", "Ginbot", "Sene", "Hamle", "Nehase", "Pagume"],
} as const;

/** Gregorian months as Amharic speakers write them. */
export const GREGORIAN_MONTHS_AM = ["ጃንዩወሪ", "ፌብሩወሪ", "ማርች", "ኤፕሪል", "ሜይ", "ጁን", "ጁላይ", "ኦገስት", "ሴፕቴምበር", "ኦክቶበር", "ኖቬምበር", "ዲሴምበር"] as const;

const EPOCH = 1_723_856; // Julian day number of 1 Meskerem 1 (Amete Mihret)

/** The Ethiopian date of a Gregorian one (month 1-12, day 1-31). */
export function toEthiopian(year: number, month: number, day: number): EthiopianDateParts {
  const jdn = Math.floor(Date.UTC(year, month - 1, day) / 86_400_000) + 2_440_588;
  const r = (((jdn - EPOCH) % 1461) + 1461) % 1461;
  const n = (r % 365) + 365 * Math.floor(r / 1460);
  return {
    year: 4 * Math.floor((jdn - EPOCH) / 1461) + Math.floor(r / 365) - Math.floor(r / 1460),
    month: Math.floor(n / 30) + 1,
    day: (n % 30) + 1,
  };
}

/** The Gregorian date (year, month 1-12, day) of an Ethiopian one. */
export function fromEthiopian(year: number, month: number, day: number): { year: number; month: number; day: number } {
  const jdn = EPOCH + 365 + 365 * (year - 1) + Math.floor(year / 4) + 30 * month + day - 31;
  const d = new Date((jdn - 2_440_588) * 86_400_000);
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate() };
}

/** "2026-11-30" (or a Date, read in UTC) → its parts, or null for anything else. */
export function parseIsoDate(value: string | Date): { year: number; month: number; day: number } | null {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : { year: value.getUTCFullYear(), month: value.getUTCMonth() + 1, day: value.getUTCDate() };
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!m) return null;
  const [year, month, day] = [Number(m[1]), Number(m[2]), Number(m[3])];
  return month >= 1 && month <= 12 && day >= 1 && day <= 31 ? { year, month, day } : null;
}

/**
 * The Ethiopian date as people write it: "ኅዳር 21 ቀን 2019 ዓ.ም." in Amharic, "21 Hidar 2019 E.C."
 * in English.
 */
export function formatEthiopian(parts: EthiopianDateParts, lang: "am" | "en" = "am"): string {
  const month = ETHIOPIAN_MONTHS[lang][parts.month - 1];
  return lang === "am" ? `${month} ${parts.day} ቀን ${parts.year} ዓ.ም.` : `${parts.day} ${month} ${parts.year} E.C.`;
}

/** The Gregorian date in Amharic: "ኖቬምበር 30, 2026". */
export function formatGregorianAm(year: number, month: number, day: number): string {
  return `${GREGORIAN_MONTHS_AM[month - 1]} ${day}, ${year}`;
}
