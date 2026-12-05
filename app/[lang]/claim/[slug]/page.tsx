import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BuilderHeader } from "@/components/builder/builder-header";
import { ClaimForm } from "@/components/demos/claim-form";
import { isLocale } from "@/lib/i18n/config";
import { getMessages } from "@/lib/i18n";
import { isDemoSlug } from "@/lib/sites/slug";
import { services } from "@/lib/server/services";

export async function generateMetadata({ params }: PageProps<"/[lang]/claim/[slug]">): Promise<Metadata> {
  const { lang } = await params;
  return { title: isLocale(lang) ? getMessages(lang).claim.metaTitle : undefined, robots: { index: false } };
}

/** "This is my business": the page a free demo's banner links to. */
export default async function ClaimPage({ params }: PageProps<"/[lang]/claim/[slug]">) {
  const { lang, slug } = await params;
  if (!isLocale(lang) || !isDemoSlug(slug) || slug.length > 40) notFound();
  const found = await services().demos?.bySlug(slug.toLowerCase());
  if (!found) notFound();
  const t = getMessages(lang);
  const name = found.projectName;
  const nameLang = /[\u1200-\u137F]/.test(name) ? "am" : "en";
  const [before, after = ""] = t.claim.title.split("{name}");
  return (
    <>
      <BuilderHeader locale={lang} t={t} />
      <main id="main" className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-4 px-4 py-10">
        <h1 className="break-words text-3xl font-bold">
          {before}
          <span lang={nameLang}>{name}</span>
          {after}
        </h1>
        <p className="text-ink-muted">{t.claim.intro}</p>
        {found.site.url && (
          <a href={found.site.url} rel="nofollow" className="inline-flex min-h-11 w-fit items-center font-medium text-ink underline underline-offset-4">{t.claim.seeSite}</a>
        )}
        <ul className="flex list-disc flex-col gap-1 ps-5 text-ink-muted">
          <li>{t.claim.point1}</li>
          <li>{t.claim.point2}</li>
          <li>{t.claim.point3}</li>
        </ul>
        <ClaimForm t={t.claim} slug={found.site.slug} lang={lang} home={`/${lang}`} />
      </main>
    </>
  );
}
