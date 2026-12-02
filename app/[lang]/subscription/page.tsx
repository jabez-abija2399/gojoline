import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BuilderHeader } from "@/components/builder/builder-header";
import { describeLink } from "@/lib/cloud/newsletter";
import { resultSite } from "@/lib/cloud/newsletter-result";
import { senderSecretOf } from "@/lib/cloud/sender";
import { format, getMessages } from "@/lib/i18n";
import { isLocale } from "@/lib/i18n/config";
import { newsletterDeps } from "@/lib/server/services";

export async function generateMetadata({ params }: PageProps<"/[lang]/subscription">): Promise<Metadata> {
  const { lang } = await params;
  // The address holds a secret: never indexed, never sent on to another site.
  return { title: isLocale(lang) ? getMessages(lang).subscription.metaTitle : undefined, robots: { index: false, follow: false }, referrer: "no-referrer" };
}

const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : "");
/** A site address as shown after a press: a host name we signed (lib/cloud/newsletter-result.ts). */
const HOST = /^[a-z0-9.-]{1,253}$/i;

/**
 * Where the links in a site's email-list emails lead (lib/cloud/newsletter.ts): confirm a sign-up
 * or unsubscribe, each with one button (a plain form to /api/public/newsletter, no script), then
 * the result. Visitors of owners' sites land here, so it is short and in both languages.
 */
export default async function SubscriptionPage({ params, searchParams }: PageProps<"/[lang]/subscription">) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const sp = await searchParams;
  const t = getMessages(lang).subscription;
  const done = one(sp.done);
  const signed = done ? resultSite(senderSecretOf(process.env.BETTER_AUTH_SECRET), { done, s: one(sp.s), e: one(sp.e), k: one(sp.k) }) : null;
  const site = signed && HOST.test(signed) ? signed : t.aSite;

  let title: string;
  let body: string;
  let button: { a: "confirm" | "leave"; token: string; label: string } | null = null;
  if (done === "confirmed") [title, body] = [t.confirmedTitle, format(t.confirmed, { site })];
  else if (done === "left") [title, body] = [t.leftTitle, format(t.left, { site })];
  else if (done === "busy") [title, body] = [t.tooManyTitle, t.tooMany];
  else {
    const a = one(sp.a) === "leave" ? "leave" : "confirm";
    const token = one(sp.t);
    const deps = newsletterDeps();
    const link = deps && token && !done ? await describeLink(deps, a, token).catch(() => null) : null;
    if (!link) [title, body] = [t.deadTitle, t.dead];
    else {
      const where = link.site || t.aSite;
      [title, body] = a === "confirm" ? [t.confirmTitle, format(t.confirmBody, { site: where })] : [t.leaveTitle, format(t.leaveBody, { site: where })];
      button = { a, token, label: a === "confirm" ? t.confirmButton : t.leaveButton };
    }
  }

  return (
    <>
      <BuilderHeader locale={lang} t={getMessages(lang)} />
      <main id="main" className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-4 px-4 py-10">
        <h1 className="text-3xl font-bold">{title}</h1>
        <p role={done ? "status" : undefined}>{body}</p>
        {button && (
          <form method="post" action="/api/public/newsletter">
            <input type="hidden" name="a" value={button.a} />
            <input type="hidden" name="t" value={button.token} />
            <input type="hidden" name="lang" value={lang} />
            <button type="submit" className="inline-flex min-h-11 items-center rounded-lg bg-ink px-5 font-semibold text-white hover:bg-ink-hover">
              {button.label}
            </button>
          </form>
        )}
        <p className="text-sm text-ink-muted">{t.footnote}</p>
      </main>
    </>
  );
}
