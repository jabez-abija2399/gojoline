import { Suspense } from "react";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { currentUser } from "@/lib/auth/session";
import { looksSignedIn } from "@/lib/auth/signed-in";
import { Examples } from "@/components/landing/examples";
import { Faq } from "@/components/landing/faq";
import { Features } from "@/components/landing/features";
import { FinalCta } from "@/components/landing/final-cta";
import { Hero } from "@/components/landing/hero";
import { MadeWith } from "@/components/landing/made-with";
import { PriceTeaser } from "@/components/landing/price-teaser";
import { Steps } from "@/components/landing/steps";
import { Watch } from "@/components/landing/watch";
import { SiteFooter } from "@/components/site/site-footer";
import { SiteHeader } from "@/components/site/site-header";
import { isLocale } from "@/lib/i18n/config";
import { getMessages } from "@/lib/i18n";
import { serif } from "@/lib/fonts-landing";
import { HERO_IDS, showcaseSites } from "@/lib/landing/showcase";
import { services } from "@/lib/server/services";
import { EXAMPLE_SLUG } from "@/lib/sites/slug";
import { LITE_RENDER_HEADER } from "@/lib/landing/lite/data";
import { launchOffer } from "@/lib/app/shell-data";
import { priceToday } from "@/lib/billing/offer-math";
import { formatBirr } from "@/components/pricing/plan-highlights";

/**
 * The home page, seven parts (docs/DECISIONS.md, 2026-12-09, Phase 1): the hero's one box, example
 * sites (then real owners' sites, once there are enough: 2026-12-12), how it works with the video, four features, prices, questions and a last call.
 */
export default async function LandingPage({ params, searchParams }: PageProps<"/[lang]">) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  // Opening the installed app: signed-in owners go straight to their sites.
  const sp = await searchParams;
  if (sp.source === "app" && (await currentUser())) redirect(`/${lang}/build`);
  const t = getMessages(lang);
  const sites = showcaseSites(lang);
  const byId = new Map(sites.map((x) => [x.id, x]));
  const heroSites = HERO_IDS.flatMap((id) => {
    const x = byId.get(id);
    return x ? [{ id, label: t.landing.demo.labels[id], name: x.name, prompt: t.landing.demo.prompts[id], marked: t.landing.demo.marked[id], shot: x.top }] : [];
  });
  // The same café, in both languages, for the language card.
  const cafe = { en: showcaseSites("en").find((s) => s.id === "cafe"), am: showcaseSites("am").find((s) => s.id === "cafe") };
  const sample = { en: { name: cafe.en?.name ?? "", tagline: cafe.en?.tagline ?? "" }, am: { name: cafe.am?.name ?? "", tagline: cafe.am?.tagline ?? "" } };
  const b = t.builder;
  const f = t.landing.features;
  const h = t.landing.hero;
  const bot = services().telegram?.username ?? "gojoline_bot";
  const [{ prices }, offer] = await Promise.all([services().billing.settings(), launchOffer()]);
  // What each plan costs today, as /pricing shows it: the launch offer's price while one is on.
  const now = new Date();
  const starterMonth = priceToday(offer, "starter_month", prices.starter_month, now);
  const businessMonth = priceToday(offer, "business_month", prices.business_month, now);
  // Fetched by the script-light home page's renderer (app/api/lite-home): add what its script needs.
  // Anyone can send this header, so it must only ever add public data: never skip auth, limits or checks.
  const lite = (await headers()).get(LITE_RENDER_HEADER) === "1";
  // The example address is built the way publishing builds real ones, and its name is reserved.
  const exampleAddress = (services().publish?.publisher.urlFor(EXAMPLE_SLUG) ?? `https://gojo-${EXAMPLE_SLUG}.vercel.app`).replace(/^https:\/\//, "");
  return (
    <>
      <SiteHeader locale={lang} t={t} nav />
      <main id="main" tabIndex={-1} className={`${serif.variable} focus:outline-none`}>
        <Hero
          lite={lite}
          signedIn={await looksSignedIn()}
          t={h}
          install={t.pwa}
          locale={lang}
          sites={heroSites}
          text={{
            chipsLabel: h.chipsLabel,
            promptLabel: h.promptLabel,
            placeholder: h.placeholder,
            build: h.build,
            langTitle: b.startLang,
            langEn: b.langEn,
            langAm: b.langAm,
            langBoth: b.langBothShort,
            picked: h.picked,
            pickedKept: h.pickedKept,
            mockLabel: h.mockLabel,
            ready: t.landing.live.readyIn,
            otherIdeas: h.otherIdeas,
            setShown: h.setShown,
          }}
        />
        {/* Each section below the first screen hydrates on its own: short tasks, not one long one. */}
        <Suspense>
          <Examples t={t.landing} names={b.templates} locale={lang} />
        </Suspense>
        {/* Real owners' sites, apart from the examples; absent until enough have agreed to be shown. */}
        <Suspense>
          <MadeWith t={t} locale={lang} />
        </Suspense>
        <Suspense>
          <Steps
            t={t.landing}
            prompt={t.landing.demo.prompts.cafe}
            buildTitle={b.tlTitle}
            buildSteps={[b.tlUnderstand, b.tlWriting, b.tlChecking, b.tlReady]}
            bot={bot}
            site={{ name: heroSites[0]?.name ?? "", shot: heroSites[0]?.shot ?? { src: "", width: 1, height: 1 } }}
            address={exampleAddress}
            languages={`${b.langEn} · ${b.langAm}`}
            video={<Watch t={t.landing.watch} g={t.guide.video} locale={lang} />}
          />
        </Suspense>
        <Suspense>
          <Features
            title={f.title}
            eyebrow={t.landing.eyebrows.features}
            items={(["language", "forms", "edits", "birr"] as const).map((key) => ({ key, title: f[key].title, body: f[key].body }))}
            m={{
              sample,
              langNames: f.language.names,
              noteTitle: t.landing.telegram.title,
              noteBody: t.landing.telegram.body,
              bot,
              ask: b.next.prices.label,
              saved: b.versionSaved.replace("{n}", "2"),
              plan: t.billing.plans.starter,
              price: `${formatBirr(starterMonth)} ${t.landing.pricing.birr}`,
              period: t.plans.perMonth,
              address: exampleAddress,
              checking: b.tlChecking,
              ready: b.tlReady,
            }}
          />
        </Suspense>
        <Suspense>
          <PriceTeaser t={t.landing} plans={t.billing.plans} perMonth={t.plans.perMonth} prices={{ starter: starterMonth, business: businessMonth }} locale={lang} />
        </Suspense>
        <Suspense>
          <Faq t={t.landing.faq} eyebrow={t.landing.eyebrows.faq} />
        </Suspense>
        <Suspense>
          <FinalCta t={t.landing.final} locale={lang} eyebrow={t.landing.eyebrows.final} templates={t.landing.nav.templates} start={{ label: t.landing.final.title, placeholder: h.placeholder }} />
        </Suspense>
      </main>
      <Suspense>
        <SiteFooter locale={lang} t={t} belowFold />
      </Suspense>
    </>
  );
}
