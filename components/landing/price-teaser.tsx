import Link from "next/link";
import { ArrowRight } from "lucide-react";
import type { Messages } from "@/lib/i18n";
import type { Locale } from "@/lib/i18n/config";
import { formatBirr } from "@/components/pricing/plan-highlights";

/**
 * The three plans in one line each, at today's prices (the launch offer's while one is on, from
 * priceToday() like /pricing), and the way to the full comparison. No second coral button.
 */
export function PriceTeaser({ t, plans, perMonth, prices, locale }: { t: Messages["landing"]; plans: Messages["billing"]["plans"]; perMonth: string; prices: { starter: number; business: number }; locale: Locale }) {
  const rows = [
    { name: plans.free, price: `${formatBirr(0)} ${t.pricing.birr}`, period: perMonth },
    { name: plans.starter, price: `${formatBirr(prices.starter)} ${t.pricing.birr}`, period: perMonth },
    { name: plans.business, price: `${formatBirr(prices.business)} ${t.pricing.birr}`, period: perMonth },
  ];
  return (
    <section id="prices" aria-labelledby="prices-title" className="below-fold [contain-intrinsic-size:auto_500px] px-4 py-16 sm:px-6 md:py-24">
      <div className="mx-auto flex max-w-3xl flex-col items-center gap-6 text-center">
        <h2 id="prices-title" className="text-3xl display text-balance sm:text-5xl">
          {t.pricing.title}
        </h2>
        <p className="max-w-[48ch] text-ink-muted sm:text-lg">{t.pricing.intro}</p>
        <ul className="grid w-full gap-3 sm:grid-cols-3">
          {rows.map((r) => (
            <li key={r.name} className="flex items-baseline justify-between gap-3 rounded-2xl border border-line bg-white px-4 py-3 sm:flex-col sm:items-center sm:gap-1 sm:py-5">
              <span className="font-semibold text-ink">{r.name}</span>
              <span className="text-xl display text-ink sm:text-2xl">
                {r.price}
                {r.period && <span className="whitespace-nowrap font-sans text-base font-normal text-ink-muted"> {r.period}</span>}
              </span>
            </li>
          ))}
        </ul>
        <Link href={`/${locale}/pricing`} className="group inline-flex min-h-12 items-center gap-2 rounded-full border border-ink px-5 font-semibold text-ink transition-colors hover:bg-ink hover:text-white">
          {t.priceTeaser.seeAll}
          <ArrowRight aria-hidden="true" className="size-4 transition-transform group-hover:translate-x-1 rtl:rotate-180" />
        </Link>
      </div>
    </section>
  );
}
