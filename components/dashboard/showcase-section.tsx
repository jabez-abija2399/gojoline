"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import type { Messages } from "@/lib/i18n";

type T = Messages["growth"]["showcase"];

/**
 * “Show my site in the Gojoline showcase, on its home page and in posts”: off by default, saved as
 * soon as it changes. Each save sends the version of the text shown here (`wording`), so the
 * server records agreement only to what the owner read. An owner who said yes to earlier text
 * (showcase only) is asked once, in place, whether the home page and the area are fine too.
 */
export function ShowcaseSection({ t, locale, projectId, state, wording }: { t: T; locale: string; projectId: string; state: { on: boolean; home: boolean } | null; wording: string }) {
  const [checked, setChecked] = useState(Boolean(state?.on));
  const [home, setHome] = useState(Boolean(state?.home));
  const [status, setStatus] = useState<"idle" | "busy" | "saved" | "home" | "failed">("idle");
  const box = useRef<HTMLInputElement>(null);
  const busy = status === "busy";
  const post = (on: boolean) => fetch(`/api/projects/${projectId}/showcase`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ on, wording }) }).catch(() => null);
  const save = async (next: boolean) => {
    if (busy) return;
    setChecked(next);
    setStatus("busy");
    const res = await post(next);
    if (res?.ok) {
      setHome(next);
      setStatus("saved");
    } else {
      setChecked(!next);
      setStatus("failed");
    }
  };
  const agreeHome = async () => {
    if (busy) return;
    setStatus("busy");
    const res = await post(true);
    if (res?.ok) {
      setHome(true);
      setStatus("home");
      // The button goes away with the question: keep the keyboard where the choice is.
      box.current?.focus();
    } else setStatus("failed");
  };
  return (
    <section id="showcase" aria-labelledby="dash-showcase-title" className="flex scroll-mt-4 flex-col gap-3 rounded-2xl border border-line bg-white p-4 sm:p-6">
      <h2 id="dash-showcase-title" className="text-base font-semibold">{t.settingTitle}</h2>
      {state === null ? (
        <p className="text-ink-muted">{t.settingNeedsLive}</p>
      ) : (
        <>
          <label className="flex min-h-11 cursor-pointer items-start gap-3">
            <input
              ref={box}
              type="checkbox"
              checked={checked}
              aria-disabled={busy}
              aria-describedby="dash-showcase-hint"
              onChange={(e) => void save(e.target.checked)}
              className="mt-0.5 size-5 shrink-0 accent-[var(--color-ink)] aria-disabled:opacity-60"
            />
            <span className="font-medium">{t.settingLabel}</span>
          </label>
          <p id="dash-showcase-hint" className="text-sm text-ink-muted">{t.settingHint}</p>
          {checked && !home ? (
            <div className="flex flex-col items-start gap-2 rounded-xl bg-sunken p-3">
              <p className="text-sm">{t.homeAsk}</p>
              <button type="button" aria-disabled={busy} onClick={() => void agreeHome()} className="inline-flex min-h-11 items-center rounded-full border border-ink px-4 font-medium text-ink transition hover:bg-white aria-disabled:opacity-60">
                {t.homeAskButton}
              </button>
            </div>
          ) : null}
          {/* Both always mounted, so screen readers announce the text when it arrives. */}
          <p role="status" className="text-sm text-ink empty:hidden">
            {status === "saved" ? (checked ? t.saved : t.savedOff) : status === "home" ? t.homeAskDone : ""}
          </p>
          <p role="alert" className="text-sm text-danger empty:hidden">
            {status === "failed" ? t.failed : ""}
          </p>
          <Link href={`/${locale}/showcase`} className="inline-flex min-h-11 w-fit items-center font-medium text-ink underline underline-offset-4 lg:min-h-9">{t.view}</Link>
        </>
      )}
    </section>
  );
}
