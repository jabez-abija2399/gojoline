import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Fragment, type ReactNode } from "react";
import { BuilderHeader } from "@/components/builder/builder-header";
import { describeLink } from "@/lib/cloud/newsletter";
import { resultSite } from "@/lib/cloud/newsletter-result";
import { senderSecretOf } from "@/lib/cloud/sender";
import { getMessages } from "@/lib/i18n";
import { isLocale } from "@/lib/i18n/config";
import { newsletterDeps } from "@/lib/server/services";

export async function generateMetadata({ params }: PageProps<"/[lang]/subscription">): Promise<Metadata> {
  const { lang } = await params;
  // The address holds a secret: never indexed, never sent on to another site.
  return { title: isLocale(lang) ? getMessages(lang).subscription.metaTitle : undefined, robots: { index: false, follow: false }, referrer: "no-referrer" };
}

const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : "");
/** A site address we show: a host name only (from our own lookup, or signed by us). */
const HOST = /^[a-z0-9.-]{1,253}$/i;

/** A text with {site} and {email} set in bold, long addresses allowed to wrap. */
function Words({ text, site, email }: { text: string; site?: string; email?: string }) {
  const parts = text.split(/(\{site\}|\{email\})/);
  const out: ReactNode[] = parts.map((p, i) =>
    p === "{site}" ? (
      <strong key={i} className="break-all">{site}</strong>
    ) : p === "{email}" ? (
      <strong key={i} className="break-all">{email}</strong>
    ) : (
      <Fragment key={i}>{p}</Fragment>
    ),
  );
  return <>{out}</>;
}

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
  const action = one(sp.a) === "leave" ? "leave" : "confirm";

  let site: string | null = null;
  let email: string | undefined;
  let title: string;
  let body: string;
  let button: { token: string; label: string } | null = null;
  if (done === "confirmed" || done === "left") {
    const signed = resultSite(senderSecretOf(process.env.BETTER_AUTH_SECRET), { done, s: one(sp.s), e: one(sp.e), k: one(sp.k) });
    site = signed && HOST.test(signed) ? signed : null;
    title = done === "confirmed" ? t.confirmedTitle : t.leftTitle;
    body = done === "confirmed" ? (site ? t.confirmed : t.confirmedPlain) : site ? t.left : t.leftPlain;
  } else if (done === "busy") {
    [title, body] = [t.tooManyTitle, t.tooMany];
  } else {
    const token = one(sp.t);
    const deps = newsletterDeps();
    const link = deps && token && !done ? await describeLink(deps, action, token).catch(() => null) : null;
    if (!link) [title, body] = [t.deadTitle, action === "confirm" ? t.deadConfirm : t.deadLeave];
    else {
      site = HOST.test(link.site) ? link.site : null;
      email = link.email;
      title = action === "confirm" ? t.confirmTitle : t.leaveTitle;
      body = action === "confirm" ? (site ? t.confirmBody : t.confirmBodyPlain) : site ? t.leaveBody : t.leaveBodyPlain;
      button = { token, label: action === "confirm" ? t.confirmButton : t.leaveButton };
    }
  }

  return (
    <>
      <BuilderHeader locale={lang} t={getMessages(lang)} />
      <main id="main" className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-4 px-4 py-10">
        <h1 className="text-3xl font-bold">{title}</h1>
        <p role={done ? "status" : undefined}>
          <Words text={body} site={site ?? undefined} email={email} />
        </p>
        {button && (
          <form method="post" action="/api/public/newsletter" className="flex flex-col gap-3">
            <input type="hidden" name="a" value={action} />
            <input type="hidden" name="t" value={button.token} />
            <input type="hidden" name="lang" value={lang} />
            <button type="submit" className="inline-flex min-h-11 w-fit items-center rounded-lg bg-ink px-5 font-semibold text-white hover:bg-ink-hover">
              {button.label}
            </button>
            {action === "confirm" && <p className="text-ink-muted">{t.confirmIgnore}</p>}
          </form>
        )}
        {site && (
          <a href={`https://${site}`} className="inline-flex min-h-11 w-fit items-center font-medium underline underline-offset-4">
            <Words text={t.backTo} site={site} />
          </a>
        )}
        <p className="text-sm text-ink-muted">{t.footnote}</p>
      </main>
    </>
  );
}
