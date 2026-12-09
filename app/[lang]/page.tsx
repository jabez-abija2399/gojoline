import { Suspense } from "react";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { currentUser } from "@/lib/auth/session";
import { looksSignedIn } from "@/lib/auth/signed-in";
import { Faq } from "@/components/landing/faq";
import { Features } from "@/components/landing/features";
import { FinalCta } from "@/components/landing/final-cta";
import { Hero } from "@/components/landing/hero";
import { Proof } from "@/components/landing/proof";
import { Steps } from "@/components/landing/steps";
import { Marquee } from "@/components/landing/marquee";
import { SiteFooter } from "@/components/site/site-footer";
import { SiteHeader } from "@/components/site/site-header";
import { isLocale } from "@/lib/i18n/config";
import { getMessages } from "@/lib/i18n";
import { serif } from "@/lib/fonts-landing";
import { Watch } from "@/components/landing/watch";
import { HERO_IDS, showcaseSites } from "@/lib/landing/showcase";
import { firstSections } from "@/lib/landing/hero-sections";
import { services } from "@/lib/server/services";
import { EXAMPLE_SLUG } from "@/lib/sites/slug";
import { LITE_RENDER_HEADER } from "@/lib/landing/lite/data";
import { launchOffer } from "@/lib/app/shell-data";
import { priceToday } from "@/lib/billing/offer-math";
import { formatBirr } from "@/components/pricing/plan-highlights";

export default async function LandingPage({ params, searchParams }: PageProps<"/[lang]">) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  // Opening the installed app: signed-in owners go straight to their sites.
  const sp = await searchParams;
  if (sp.source === "app" && (await currentUser())) redirect(`/${lang}/build`);
  const t = getMessages(lang);
  const sites = showcaseSites(lang);
  const byId = new Map(sites.map((x) => [x.id, x]));
  const stageSites = HERO_IDS.flatMap((id) => {
    const x = byId.get(id);
    return x ? [{ id, label: t.landing.demo.labels[id], name: x.name, prompt: t.landing.demo.prompts[id], shot: x.brand ?? x.top, sections: firstSections(id, lang), marked: t.landing.demo.marked[id] }] : [];
  });
  // The same café, in both languages, for the language card.
  const cafe = { en: showcaseSites("en").find((s) => s.id === "cafe"), am: showcaseSites("am").find((s) => s.id === "cafe") };
  const sample = { en: { name: cafe.en?.name ?? "", tagline: cafe.en?.tagline ?? "" }, am: { name: cafe.am?.name ?? "", tagline: cafe.am?.tagline ?? "" } };
  const b = t.builder;
  const f = t.landing.features;
  const bot = services().telegram?.username ?? "gojoline_bot";
  const [{ prices }, offer] = await Promise.all([services().billing.settings(), launchOffer()]);
  // What Starter costs today, as /pricing shows it: the launch offer's price while one is on.
  const starterMonth = priceToday(offer, "starter_month", prices.starter_month, new Date());
  // The example address is built the way publishing builds real ones, and its name is reserved.
  // Fetched by the script-light home page's renderer (app/api/lite-home): add what its script needs.
  // Anyone can send this header, so it must only ever add public data: never skip auth, limits or checks.
  const lite = (await headers()).get(LITE_RENDER_HEADER) === "1";
  const exampleAddress = (services().publish?.publisher.urlFor(EXAMPLE_SLUG) ?? `https://gojo-${EXAMPLE_SLUG}.vercel.app`).replace(/^https:\/\//, "");
  return (
    <>
      <div aria-hidden="true" className="read-progress" />
      <div aria-hidden="true" className="pointer-events-none fixed inset-y-0 start-10 z-0 border-s border-line max-xl:hidden" />
      <div aria-hidden="true" className="pointer-events-none fixed inset-y-0 end-10 z-0 border-e border-line max-xl:hidden" />
      <SiteHeader locale={lang} t={t} nav />
      <main id="main" tabIndex={-1} className={`${serif.variable} focus:outline-none`}>
        <Hero
          lite={lite}
          live={t.landing.live}
          pillars={t.landing.pillars}
          pillarsLabel={t.landing.pillarsLabel}
          you={b.you}
          assistant={b.assistant}
          signedIn={await looksSignedIn()}
          t={t.landing.hero}
          locale={lang}
          sites={stageSites}
          install={t.pwa}
          promptTitle={t.landing.hero.promptTitle}
          templates={{ href: `/${lang}/templates`, label: t.landing.nav.seeTemplates }}
          text={{
            chipsLabel: t.landing.hero.chipsLabel,
            promptLabel: t.landing.hero.promptLabel,
            placeholder: t.landing.hero.placeholder,
            build: t.landing.hero.build,
            langTitle: b.startLang,
            langEn: b.langEn,
            langAm: b.langAm,
            langBoth: b.langBothShort,
            buildTitle: b.tlTitle,
            buildSteps: [b.tlUnderstand, b.tlWriting, b.tlChecking, b.tlReady],
            ready: b.readyTitle,
            publish: b.publish,
            chatPlaceholder: b.chatPlaceholder,
            showcaseLabel: t.landing.hero.showcaseLabel,
            picked: t.landing.hero.picked,
            pauseDemo: t.landing.hero.pauseDemo,
            previewSizes: b.previewTitle,
            ideasLabel: b.ideasLabel,
            previewPhone: b.previewPhone,
            previewDesktop: b.previewDesktop,
            noteTitle: t.landing.telegram.title,
            noteBody: t.landing.telegram.body,
            saved: b.versionSaved.replace("{n}", "1"),
          }}
        />
        {/* Each section below the first screen hydrates on its own: short tasks, not one long one. */}
        <Suspense>
          <Proof t={t.landing} locale={lang} cafeName={{ en: cafe.en?.name ?? "", am: cafe.am?.name ?? "" }} />
        </Suspense>
        <Suspense>
          <Marquee title={t.landing.marquee.title} names={t.builder.templates} pause={t.landing.marquee.pause} />
        </Suspense>
        <Suspense>
          <Steps t={t.landing} prompt={t.landing.demo.prompts.cafe} buildTitle={b.tlTitle} buildSteps={[b.tlUnderstand, b.tlWriting, b.tlChecking, b.tlReady]} bot={bot} site={{ name: stageSites[0]?.name ?? "", shot: stageSites[0]?.shot ?? { src: "", width: 1, height: 1 } }} address={exampleAddress} languages={`${b.langEn} · ${b.langAm}`} />
        </Suspense>
        <Suspense>
          <Watch t={t.landing.watch} g={t.guide.video} locale={lang} />
        </Suspense>
        <Suspense>
          <Features
            title={f.title}
            eyebrow={t.landing.eyebrows.features}
            items={(["language", "forms", "edits", "birr", "domain", "safe"] as const).map((key) => ({ key, title: f[key].title, body: f[key].body }))}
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
          <Faq t={t.landing.faq} eyebrow={t.landing.eyebrows.faq} />
        </Suspense>
        <Suspense>
          <FinalCta t={t.landing.final} locale={lang} eyebrow={t.landing.eyebrows.final} templates={t.landing.nav.templates} />
        </Suspense>
      </main>
      <Suspense>
        <SiteFooter locale={lang} t={t} belowFold />
      </Suspense>
    </>
  );
}
