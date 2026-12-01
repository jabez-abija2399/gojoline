"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { cn } from "@/lib/utils";

export type PayMethod = { bank: "telebirr" | "cbe" | "awash" | "dashen" | "abyssinia" | "other"; name?: string; account: string; holder: string };

const BANKS: Record<Exclude<PayMethod["bank"], "other">, { en: string; am: string }> = {
  telebirr: { en: "telebirr", am: "ቴሌብር" },
  cbe: { en: "Commercial Bank of Ethiopia", am: "የኢትዮጵያ ንግድ ባንክ" },
  awash: { en: "Awash Bank", am: "አዋሽ ባንክ" },
  dashen: { en: "Dashen Bank", am: "ዳሽን ባንክ" },
  abyssinia: { en: "Bank of Abyssinia", am: "አቢሲኒያ ባንክ" },
};

const WORDS = {
  en: { name: "Name:", copy: "Copy number", copied: "Copied", receipt: "Send the receipt on Telegram" },
  am: { name: "ስም፦", copy: "ቁጥሩን ይቅዱ", copied: "ተቀድቷል", receipt: "ደረሰኙን በቴሌግራም ይላኩ" },
};

/**
 * How to pay by transfer: each telebirr or bank account with a one-tap copy button, and a link to
 * send the receipt on Telegram. Account numbers are shown as given; nothing is stored or sent.
 */
export function PayTransfer({ methods, receiptTelegram, lang = "en", className }: { methods: PayMethod[]; /** The shop's Telegram username, for the receipt. */ receiptTelegram?: string; lang?: "am" | "en"; className?: string }) {
  const w = WORDS[lang];
  // "@shop", "shop" or "https://t.me/shop": the bare username, only if it's a real one.
  const tg = receiptTelegram?.trim().replace(/^https?:\/\/t\.me\//, "").replace(/^@/, "");
  return (
    <div className={cn("flex flex-col gap-3", className)} lang={lang}>
      <ul className="grid gap-3 sm:grid-cols-2">
        {methods.map((m, i) => (
          <li key={i} className="flex flex-col gap-3 rounded-xl border bg-card p-4 text-card-foreground">
            <p className="font-semibold">{m.bank === "other" ? m.name : BANKS[m.bank][lang]}</p>
            <p className="text-sm text-muted-foreground">
              {w.name} <span className="font-medium text-foreground">{m.holder}</span>
            </p>
            <CopyNumber value={m.account} copy={w.copy} copied={w.copied} />
          </li>
        ))}
      </ul>
      {tg && /^[A-Za-z][A-Za-z0-9_]{4,31}$/.test(tg) && (
        <a href={`https://t.me/${tg}`} target="_blank" rel="noopener noreferrer" className="w-fit font-medium underline underline-offset-4">
          {w.receipt}
        </a>
      )}
    </div>
  );
}

function CopyNumber({ value, copy, copied }: { value: string; copy: string; copied: string }) {
  const [done, setDone] = useState(false);
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-lg bg-muted px-3 py-2">
      <span className="font-mono text-lg tracking-wide whitespace-nowrap tabular-nums">{value}</span>
      <button
        type="button"
        onClick={() => {
          void navigator.clipboard?.writeText(value.replace(/\s/g, "")).then(() => {
            setDone(true);
            setTimeout(() => setDone(false), 2000);
          });
        }}
        className="inline-flex min-h-11 items-center gap-1.5 rounded-md px-2 text-sm font-medium hover:bg-background"
      >
        {done ? <Check aria-hidden="true" className="size-4" /> : <Copy aria-hidden="true" className="size-4" />}
        <span aria-live="polite">{done ? copied : copy}</span>
      </button>
    </div>
  );
}
