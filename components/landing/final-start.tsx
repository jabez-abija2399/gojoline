"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowUp } from "lucide-react";
import { saveLandingPrompt } from "@/components/builder/start-prompt";
import type { Locale } from "@/lib/i18n/config";

/**
 * The closing band's box: the hero's box again, small, so a visitor who read to the end can start
 * without scrolling back up. Same hand-off as the hero (start-prompt.ts, then sign-in and build);
 * the site's language is the page's (the builder lets them change it). The script-light page wires
 * the same markup (lib/landing/lite/client/stage.ts).
 */
export function FinalStart({ locale, signedIn, t }: { locale: Locale; signedIn: boolean; t: { label: string; placeholder: string; build: string } }) {
  const router = useRouter();
  const [text, setText] = useState("");
  const next = `/${locale}/build`;
  return (
    <form
      data-final-start=""
      data-signed-in={signedIn ? "" : undefined}
      action={signedIn ? next : `/${locale}/sign-in`}
      onSubmit={(e) => {
        e.preventDefault();
        if (text.trim()) saveLandingPrompt({ text, languages: [locale] });
        router.push(signedIn ? next : `/${locale}/sign-in?next=${next}`);
      }}
      className="reveal flex w-full max-w-xl flex-col gap-2 rounded-3xl bg-white p-2 text-start shadow-[0_24px_70px_-28px_rgb(0_0_0/0.6)] has-[textarea:focus-visible]:outline has-[textarea:focus-visible]:outline-3 has-[textarea:focus-visible]:outline-offset-2 has-[textarea:focus-visible]:outline-white sm:flex-row sm:items-end"
    >
      <input type="hidden" name="next" value={next} />
      <label htmlFor="final-prompt" className="sr-only">
        {t.label}
      </label>
      <textarea
        id="final-prompt"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) e.currentTarget.form?.requestSubmit();
        }}
        rows={2}
        maxLength={4000}
        placeholder={t.placeholder}
        className="block max-h-40 min-h-14 w-full resize-none rounded-2xl bg-transparent px-3 pt-3 pb-2 text-lg text-ink [field-sizing:content] placeholder:text-ink-muted focus-visible:outline-none"
      />
      <button type="submit" className="group inline-flex min-h-12 shrink-0 items-center justify-center gap-2 rounded-full bg-coral ps-5 pe-2 text-lg font-semibold text-on-coral transition hover:bg-coral-hover">
        {t.build}
        <span aria-hidden="true" className="flex size-8 items-center justify-center rounded-full bg-ink text-white">
          <ArrowUp className="size-4" strokeWidth={3} />
        </span>
      </button>
    </form>
  );
}
