import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { TemplatesBrowser } from "@/components/landing/templates-browser";
import { SiteFooter } from "@/components/site/site-footer";
import { SiteHeader } from "@/components/site/site-header";
import { serif } from "@/lib/fonts-landing";
import { isLocale } from "@/lib/i18n/config";
import { getMessages } from "@/lib/i18n";
import { TEMPLATE_FEATURES, TEMPLATE_STYLES, templateCatalog } from "@/lib/landing/catalog";
import { z } from "zod";
import { TEMPLATE_CATEGORIES, type TemplateCategory } from "@/lib/landing/template-categories";
import { TEMPLATE_INFO } from "@/lib/landing/template-info";
import { looksSignedIn } from "@/lib/auth/signed-in";

/** The category in the address (?category=food); anything else means all templates. */
async function pickedCategory(searchParams: PageProps<"/[lang]/templates">["searchParams"]): Promise<TemplateCategory | null> {
  const parsed = z.enum(TEMPLATE_CATEGORIES).safeParse((await searchParams).category);
  return parsed.success ? parsed.data : null;
}

export async function generateMetadata({ params, searchParams }: PageProps<"/[lang]/templates">): Promise<Metadata> {
  const { lang } = await params;
  if (!isLocale(lang)) return {};
  const t = getMessages(lang).landing.gallery;
  const category = await pickedCategory(searchParams);
  return { title: category ? `${t.categories[category]} · ${t.title}` : t.title, description: t.intro };
}

/** Every starter site: search, filter, open one to see all its sections, then use it. */
export default async function TemplatesPage({ params }: PageProps<"/[lang]/templates">) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const t = getMessages(lang);
  const g = t.landing.gallery;
  // The cookie alone (no database trip on a public page): /build checks the real session and sends anyone else to sign-in.
  const signedIn = await looksSignedIn();
  // Two more kinds of business each template suits, for its card (the first is its own name, near enough).
  const goodFor = Object.fromEntries(Object.entries(TEMPLATE_INFO).map(([id, info]) => [id, info.designedFor[lang].slice(1, 3)]));
  return (
    <>
      <SiteHeader locale={lang} t={t} nav current="templates" />
      <main id="main" tabIndex={-1} className={`${serif.variable} flex-1 focus:outline-none`}>
        <div className="mx-auto flex max-w-7xl flex-col gap-10 px-4 py-12 sm:px-6 md:py-20">
          <header className="flex flex-col items-center gap-4 text-center">
            <h1 className="max-w-[7em] text-[2.25rem] display min-[400px]:text-5xl sm:text-6xl">{g.title}</h1>
            <p className="max-w-[60ch] text-lg text-ink-muted">{g.intro}</p>
          </header>
          <TemplatesBrowser
            items={templateCatalog(lang)}
            labels={t.builder.templates}
            about={g.about}
            goodFor={goodFor}
            locale={lang}
            signedIn={signedIn}
            categories={[...TEMPLATE_CATEGORIES]}
            styles={[...TEMPLATE_STYLES]}
            features={[...TEMPLATE_FEATURES]}
            t={{
              searchLabel: g.searchLabel,
              searchPlaceholder: g.searchPlaceholder,
              results: g.results,
              oneResult: g.oneResult,
              category: g.category,
              all: g.all,
              allTemplates: g.allTemplates,
              style: g.style,
              includes: g.includes,
              filters: g.filters,
              clear: g.clear,
              none: g.none,
              seeAll: g.seeAll,
              seeAllOne: g.seeAllOne,
              common: g.common,
              shownOf: g.shownOf,
              showAll: g.showAll,
              goodFor: g.goodFor,
              useThis: g.useThis,
              view: g.view,
              actionFor: g.actionFor,
              ownTitle: g.ownTitle,
              ownText: g.ownText,
              promptLabel: t.landing.hero.promptLabel,
              placeholder: t.landing.hero.placeholder,
              listSeparator: t.landing.templatePreview.listSeparator,
              build: t.landing.final.cta,
              listLabel: g.listLabel,
              categories: g.categories,
              styles: g.styles,
              features: g.features,
            }}
          />
        </div>
      </main>
      <SiteFooter locale={lang} t={t} />
    </>
  );
}
