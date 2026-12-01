import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SiteFooter } from "@/components/site/site-footer";
import { SiteHeader } from "@/components/site/site-header";
import { CopyCommand } from "@/components/registry-page/copy-command";
import { Eyebrow } from "@/components/landing/eyebrow";
import { isLocale } from "@/lib/i18n/config";
import { getMessages } from "@/lib/i18n";
import { componentsPage } from "@/lib/i18n/messages/components-page";
import { EthiopianDate } from "@/registry/gojoline/components/ethiopian-date";
import { PayTransfer } from "@/registry/gojoline/components/pay-transfer";
import { TelegramOrderButton } from "@/registry/gojoline/components/telegram-order-button";

const ITEMS = ["ethiopian-date", "pay-transfer", "telegram-order"] as const;

export async function generateMetadata({ params }: PageProps<"/[lang]/components">): Promise<Metadata> {
  const { lang } = await params;
  if (!isLocale(lang)) return {};
  const c = componentsPage[lang];
  return { title: c.title, description: c.metaDescription, alternates: { languages: { en: "/en/components", am: "/am/components" } } };
}

/** Today in Addis Ababa, as YYYY-MM-DD. */
function addisToday(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Addis_Ababa" }).format(new Date());
}

export default async function Page({ params }: PageProps<"/[lang]/components">) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const t = getMessages(lang);
  const c = componentsPage[lang];
  const base = (process.env.NEXT_PUBLIC_APP_URL ?? "https://gojoline.afridea.et").replace(/\/$/, "");
  const examples: Record<(typeof ITEMS)[number], React.ReactNode> = {
    "ethiopian-date": <EthiopianDate date={addisToday()} lang={lang} withGregorian className="text-lg" />,
    "pay-transfer": <PayTransfer lang={lang} methods={[{ bank: "telebirr", account: "0911 000 000", holder: lang === "am" ? "ሰላም ቡና" : "Selam Coffee" }, { bank: "cbe", account: "1000 0000 0000", holder: lang === "am" ? "ሰላም ቡና" : "Selam Coffee" }]} />,
    "telegram-order": <TelegramOrderButton lang={lang} shop={lang === "am" ? "ሰላም ቡና" : "Selam Coffee"} telegram="gojoline_bot" lines={[{ name: "Macchiato", quantity: 2, unitMinor: 6000 }, { name: lang === "am" ? "ፍርፍር" : "Firfir", quantity: 1, unitMinor: 18000 }]} />,
  };
  return (
    <>
      <SiteHeader locale={lang} t={t} />
      <main id="main" className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-12 px-4 py-12 md:py-16">
        <header className="flex flex-col gap-4">
          <Eyebrow>{c.eyebrow}</Eyebrow>
          <h1 className="font-display text-4xl leading-tight font-bold md:text-5xl">{c.title}</h1>
          <p className="max-w-[60ch] text-lg text-ink-muted">{c.intro}</p>
          <p className="max-w-[60ch] text-ink-muted">{c.how}</p>
        </header>
        {ITEMS.map((id) => (
          <section key={id} aria-labelledby={`c-${id}`} className="flex flex-col gap-5 rounded-3xl border border-line bg-white p-5 md:p-8">
            <div className="flex flex-col gap-1.5">
              <h2 id={`c-${id}`} className="text-2xl font-bold">
                {c.items[id].title}
              </h2>
              <p className="text-ink-muted">{c.items[id].body}</p>
            </div>
            <div className="flex flex-col gap-2">
              <p className="text-sm font-semibold text-ink-muted">{c.example}</p>
              <div className="rounded-2xl border border-dashed border-line bg-paper p-4 md:p-6">{examples[id]}</div>
            </div>
            <div className="flex flex-col gap-2">
              <p className="text-sm font-semibold text-ink-muted">{c.install}</p>
              <CopyCommand command={`npx shadcn@latest add ${base}/registry/${id}.json`} copy={c.copy} copied={c.copied} />
            </div>
          </section>
        ))}
        <p className="text-sm text-ink-muted">{c.licence}</p>
      </main>
      <SiteFooter locale={lang} t={t} />
    </>
  );
}
