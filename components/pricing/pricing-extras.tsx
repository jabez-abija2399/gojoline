import { Check, Info, MessageCircle, Sparkles } from "lucide-react";
import Link from "next/link";
import type { Messages } from "@/lib/i18n";
import { format } from "@/lib/i18n/format";
import type { Locale } from "@/lib/i18n/config";
import { formatBirr } from "./plan-highlights";
import { OfferBadge, WasPrice } from "./offer-price";

/** Where people reach us (the brand's Telegram bot; also on the legal pages). */
export const CONTACT_URL = "https://t.me/gojoline_bot";

/**
 * What a change buys, by size (the sizes' prices come from Admin → Settings), what uses none,
 * and what happens at zero: the questions people have before they pay for changes.
 */
export function PricingCosts({ t, sizes }: { t: Messages["plans"]["costs"]; sizes: { small: number; medium: number; large: number } }) {
  const cost = (n: number) => (n === 1 ? t.one : format(t.many, { n }));
  return (
    <section aria-labelledby="costs-title" className="flex flex-col gap-4">
      <h2 id="costs-title" className="text-2xl font-semibold tracking-tight sm:text-3xl">{t.title}</h2>
      <p className="max-w-[60ch] text-ink-muted">{t.intro}</p>
      <div className="grid gap-4 md:grid-cols-2">
        <div className="rounded-2xl border border-line bg-white">
          <h3 className="sr-only">{t.sizesLabel}</h3>
          <dl className="flex flex-col divide-y divide-line">
            {(["small", "medium", "large"] as const).map((s) => (
              <div key={s} className="flex items-baseline justify-between gap-4 p-4 sm:px-6">
                <dt>{t[s]}</dt>
                <dd className="shrink-0 font-semibold whitespace-nowrap tabular-nums">{cost(sizes[s])}</dd>
              </div>
            ))}
          </dl>
        </div>
        <div className="flex flex-col gap-4">
          <div className="rounded-2xl border border-line bg-white p-4 sm:px-6">
            <h3 className="font-semibold">{t.freeTitle}</h3>
            <ul className="mt-2 flex flex-col gap-1.5">
              {t.free.map((item) => (
                <li key={item} className="flex gap-2">
                  <Check aria-hidden="true" className="mt-1 size-4 shrink-0 text-ink" strokeWidth={2.5} />
                  {item}
                </li>
              ))}
            </ul>
          </div>
          <div className="rounded-2xl border border-line bg-white p-4 sm:px-6">
            <h3 className="font-semibold">{t.zeroTitle}</h3>
            <p className="mt-2 text-ink-muted">{t.zero}</p>
            <a href="#extras-title" className="mt-1 inline-flex min-h-11 items-center font-medium text-link underline underline-offset-4 lg:min-h-9">{t.getMore}</a>
          </div>
        </div>
      </div>
    </section>
  );
}

/** "Good to know": the rules people ask about before paying. */
export function PricingNotes({ t }: { t: Messages["plans"]["notes"] }) {
  return (
    <section aria-labelledby="notes-title" className="rounded-3xl border border-line bg-white p-6 sm:p-8">
      <h2 id="notes-title" className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
        <Info aria-hidden="true" className="size-6 shrink-0" /> {t.title}
      </h2>
      <ul className="mt-4 grid gap-x-8 gap-y-3 md:grid-cols-2">
        {t.items.map((item) => (
          <li key={item} className="flex gap-3">
            <span aria-hidden="true" className="mt-2.5 size-1.5 shrink-0 rounded-full bg-ink" />
            <span>{item}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Extra changes (price from settings) and done-for-you setup (ask us). */
export function PricingExtras({
  t,
  locale,
  topupMinor,
  topupCredits,
  topupHref,
  offer,
}: {
  t: Messages["plans"]["extras"];
  locale: Locale;
  topupMinor: number;
  topupCredits: number;
  topupHref?: string;
  /** The launch offer on extra changes: its price, badge and "was …" text. */
  offer?: { priceMinor: number; badge: string; was: string; birr: string } | null;
}) {
  return (
    <section aria-labelledby="extras-title" className="flex flex-col gap-4">
      <h2 id="extras-title" className="scroll-mt-24 text-2xl font-semibold tracking-tight sm:text-3xl">{t.title}</h2>
      <ul className="grid gap-4 md:grid-cols-2">
        <li className="flex flex-col gap-3 rounded-2xl border border-line bg-white p-6">
          <h3 className="flex items-center gap-2 text-lg font-semibold">
            <Sparkles aria-hidden="true" className="size-5 shrink-0" /> {t.topupTitle}
          </h3>
          {offer && <OfferBadge text={offer.badge} />}
          <p className="flex-1 text-ink-muted">
            {format(t.topupBody, { n: topupCredits, price: formatBirr(offer?.priceMinor ?? topupMinor) })}
            {offer && <> <WasPrice price={`${formatBirr(topupMinor)} ${offer.birr}`} was={offer.was} /></>}
          </p>
          <Link href={topupHref ?? `/${locale}/sign-in?next=/${locale}/billing`} className="inline-flex min-h-11 w-fit items-center rounded-full border border-line px-5 font-semibold hover:border-faint lg:min-h-9">
            {t.topupCta}
          </Link>
        </li>
        <li className="flex flex-col gap-3 rounded-2xl border border-line bg-white p-6">
          <h3 className="flex items-center gap-2 text-lg font-semibold">
            <MessageCircle aria-hidden="true" className="size-5 shrink-0" /> {t.setupTitle}
          </h3>
          <p className="flex-1 text-ink-muted">{t.setupBody}</p>
          <p className="font-semibold">{t.setupPrice}</p>
          <a href={CONTACT_URL} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 w-fit items-center rounded-full border border-line px-5 font-semibold hover:border-faint lg:min-h-9">
            {t.setupCta}
          </a>
        </li>
      </ul>
    </section>
  );
}
