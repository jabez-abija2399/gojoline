import { useState } from "react";
import { SectionHead } from "../components/SectionHead";
import { useSite } from "../lib/context";
import { orderLinks } from "../lib/order-message";
import type { Lang, PaySection } from "../lib/types";

/** Only sites with a pay section load these words (the pay code is left out of other sites). */
const WORDS = {
  en: { payTo: "Name:", copyNumber: "Copy number", copiedNumber: "Copied", receiptTelegram: "Send the receipt on Telegram", receiptWhatsapp: "Send the receipt on WhatsApp", receiptMessage: "Hello {name}! I have paid. Here is my receipt:" },
  am: { payTo: "ስም፦", copyNumber: "ቁጥሩን ይቅዱ", copiedNumber: "ተቀድቷል", receiptTelegram: "ደረሰኙን በቴሌግራም ይላኩ", receiptWhatsapp: "ደረሰኙን በዋትስአፕ ይላኩ", receiptMessage: "ሰላም {name}! ከፍያለሁ። ደረሰኜ ይኸው፦" },
} satisfies Record<Lang, Record<string, string>>;
const uiText = (key: keyof (typeof WORDS)["en"], lang: Lang) => WORDS[lang][key];

const BANKS = {
  telebirr: { en: "Telebirr", am: "ቴሌብር" },
  cbe: { en: "Commercial Bank of Ethiopia", am: "የኢትዮጵያ ንግድ ባንክ" },
  awash: { en: "Awash Bank", am: "አዋሽ ባንክ" },
  dashen: { en: "Dashen Bank", am: "ዳሸን ባንክ" },
  abyssinia: { en: "Bank of Abyssinia", am: "አቢሲኒያ ባንክ" },
} as const;

/** Where to send money, each account with a copy button, then where to send the receipt. */
export function Pay({ section }: { section: PaySection }) {
  const { site, text, lang } = useSite();
  const receipt = orderLinks(site.business, uiText("receiptMessage", lang).replace("{name}", () => text(site.name)));
  return (
    <section id={section.id ?? "pay"} className="section">
      <div className="container-site flex flex-col gap-8 md:gap-10">
        <SectionHead eyebrow={section.eyebrow} heading={section.heading} intro={section.intro} />
        <ul role="list" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {section.methods.map((m, i) => (
            <li key={i} className="card reveal flex flex-col gap-3 p-5">
              <p className="font-semibold">{m.kind === "other" ? text(m.name) : BANKS[m.kind][lang]}</p>
              <Account account={m.account} />
              <p className="text-sm text-muted">
                {uiText("payTo", lang)} <span className="font-semibold text-[var(--site-text)]">{text(m.holder)}</span>
              </p>
            </li>
          ))}
        </ul>
        {(section.note || receipt.telegram || receipt.whatsapp) && (
          <div className="flex flex-col gap-3">
            {section.note && <p className="max-w-[60ch] whitespace-pre-line">{text(section.note)}</p>}
            <div className="flex flex-wrap gap-3">
              {receipt.telegram && (
                <a href={receipt.telegram} target="_blank" rel="noopener" className="btn btn-primary">
                  {uiText("receiptTelegram", lang)}
                </a>
              )}
              {receipt.whatsapp && (
                <a href={receipt.whatsapp} target="_blank" rel="noopener" className={`btn ${receipt.telegram ? "btn-outline" : "btn-primary"}`}>
                  {uiText("receiptWhatsapp", lang)}
                </a>
              )}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

function Account({ account }: { account: string }) {
  const { lang } = useSite();
  const [copied, setCopied] = useState(false);
  const digits = account.replace(/[^\d+]/g, "");
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-site bg-primary-soft px-3 py-2">
      <span className="font-heading text-xl font-bold tabular-nums tracking-wide [overflow-wrap:anywhere]">{account}</span>
      {/* A "[your account number]" still to be filled has nothing to copy. */}
      {!/^\[.*\]$/.test(account) && (
      <button
        type="button"
        className="arrow-link min-h-11 text-sm"
        onClick={() =>
          void navigator.clipboard
            ?.writeText(digits)
            .then(() => {
              setCopied(true);
              setTimeout(() => setCopied(false), 2000);
            })
            .catch(() => undefined)
        }
      >
        <span aria-live="polite">{copied ? uiText("copiedNumber", lang) : uiText("copyNumber", lang)}</span>
      </button>
      )}
    </div>
  );
}
