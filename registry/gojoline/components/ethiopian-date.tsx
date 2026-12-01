import { formatEthiopian, formatGregorianAm, parseIsoDate, toEthiopian } from "@/registry/gojoline/lib/ethiopian-calendar";
import { cn } from "@/lib/utils";

/**
 * A date as Ethiopians read it: the Ethiopian date, and the Gregorian one beside it when asked.
 * Works on the server and in the browser, the same text everywhere (no hydration mismatch).
 *
 *   <EthiopianDate date="2026-11-30" />                 → ኅዳር 21 ቀን 2019 ዓ.ም.
 *   <EthiopianDate date="2026-11-30" withGregorian />   → ኅዳር 21 ቀን 2019 ዓ.ም. · ኖቬምበር 30, 2026
 *   <EthiopianDate date="2026-11-30" lang="en" />       → 21 Hidar 2019 E.C.
 */
export function EthiopianDate({ date, lang = "am", withGregorian = false, className }: { date: string | Date; lang?: "am" | "en"; withGregorian?: boolean; className?: string }) {
  const g = parseIsoDate(date);
  if (!g) return null;
  const ethiopian = formatEthiopian(toEthiopian(g.year, g.month, g.day), lang);
  const iso = `${g.year}-${String(g.month).padStart(2, "0")}-${String(g.day).padStart(2, "0")}`;
  const gregorian = lang === "am" ? formatGregorianAm(g.year, g.month, g.day) : new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
  return (
    <time dateTime={iso} lang={lang} className={cn("tabular-nums", className)}>
      {ethiopian}
      {withGregorian && (
        <>
          <span aria-hidden="true"> · </span>
          <span className="text-muted-foreground">{gregorian}</span>
        </>
      )}
    </time>
  );
}
