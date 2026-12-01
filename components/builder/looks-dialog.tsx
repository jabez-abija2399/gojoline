"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { Check, Loader2, X } from "lucide-react";
import type { Messages } from "@/lib/i18n";
import type { Locale } from "@/lib/i18n/config";
import { LOOK_IDS, LOOKS, type LookId } from "@/lib/template/look-ids";

type T = Messages["builder"];
export type LookApplied = { name: string; ownColours: boolean; keepColours: boolean };

/**
 * Every look in a grid of thumbnails (example sites, marked as such). One tap applies it: free,
 * saved as a new version so Undo brings the old look back. Focus stays on the tapped look while it
 * applies, and an error is shown beside it.
 */
export function LooksDialog({ t, locale, projectId, open, onClose, onApplied }: { t: T; locale: Locale; projectId: string; open: boolean; onClose: () => void; onApplied: (data: { versions: unknown; version: { number: number } }, info: LookApplied) => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [current, setCurrent] = useState<LookId | null>(null);
  const [keep, setKeep] = useState(false);
  const [busy, setBusy] = useState<LookId | null>(null);
  const [error, setError] = useState<{ look: LookId; text: string } | null>(null);
  const errorRef = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      setError(null);
      d.showModal();
      fetch(`/api/projects/${projectId}/look`)
        .then((r) => (r.ok ? r.json() : null))
        .then((data: { look?: LookId | null } | null) => setCurrent(data?.look ?? null))
        .catch(() => undefined);
    }
    if (!open && d.open) d.close();
  }, [open, projectId]);

  useEffect(() => {
    if (error) errorRef.current?.scrollIntoView({ block: "nearest" });
  }, [error]);

  const close = () => {
    if (!busy) onClose();
  };

  async function apply(look: LookId) {
    if (busy) return;
    setBusy(look);
    setError(null);
    const res = await fetch(`/api/projects/${projectId}/look`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ look, keepColours: keep }) }).catch(() => null);
    setBusy(null);
    if (!res?.ok) {
      const text = res?.status === 409 ? t.lookBusy : res?.status === 429 ? t.lookRate : res?.status === 503 ? t.lookPaused : t.lookFailed;
      setError({ look, text });
      return;
    }
    const data = (await res.json()) as { versions: unknown; version: { number: number }; ownColours: boolean };
    setCurrent(look);
    onApplied(data, { name: t.lookNames[look], ownColours: data.ownColours, keepColours: keep });
    // Closed here and now: focus goes back to the button that opened it, then the parent moves it on (the close event tells the parent).
    ref.current?.close();
  }

  return (
    <dialog
      ref={ref}
      aria-labelledby="looks-title"
      aria-describedby="looks-intro"
      // The dialog can close itself (a second Escape): the parent always hears about it.
      onClose={onClose}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => e.target === ref.current && close()}
      className="m-auto max-h-[92dvh] w-[min(96vw,44rem)] overflow-y-auto rounded-2xl border border-line bg-white p-0 text-ink shadow-2xl backdrop:bg-scrim open:animate-[pop-in_0.2s_ease-out]"
    >
      <div className="flex flex-col gap-4 p-5 sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div className="flex flex-col gap-1">
            <h2 id="looks-title" className="text-lg font-semibold">
              {t.lookTitle}
            </h2>
            <p id="looks-intro" className="text-sm text-ink-muted">
              {t.lookIntro}
            </p>
          </div>
          <button type="button" onClick={close} aria-disabled={busy ? true : undefined} aria-label={t.close} className="flex size-11 shrink-0 items-center justify-center rounded-lg text-ink-muted hover:bg-sunken hover:text-ink aria-disabled:opacity-50 lg:size-9">
            <X aria-hidden="true" className="size-5" />
          </button>
        </div>
        <label className="inline-flex min-h-11 w-fit cursor-pointer items-center gap-2.5 text-sm font-medium lg:min-h-9">
          <input type="checkbox" checked={keep} onChange={(e) => setKeep(e.target.checked)} className="size-5 accent-ink" />
          {t.lookKeep}
        </label>
        {/* Always present (hidden when quiet), so "Changing the look..." is read out. */}
        <p role="status" className={busy ? "text-sm text-ink-muted" : "sr-only"}>
          {busy ? t.lookApplying : ""}
        </p>
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3" aria-busy={Boolean(busy)}>
          {LOOK_IDS.map((look) => {
            const now = current === look;
            return (
              <li key={look} className="flex flex-col gap-1.5">
                <button
                  type="button"
                  onClick={() => void apply(look)}
                  // Not `disabled`: the pressed button keeps keyboard focus while the look is applied.
                  aria-disabled={busy ? true : undefined}
                  aria-current={now ? "true" : undefined}
                  className={`group flex w-full flex-col gap-2 rounded-xl border p-1.5 text-start transition-colors aria-disabled:cursor-default ${now ? "border-ink" : "border-line hover:border-faint"} ${busy && busy !== look ? "opacity-50" : ""}`}
                >
                  <span className="relative block overflow-hidden rounded-lg bg-sunken">
                    <Image src={`/templates/${LOOKS[look]}/${locale}-card.webp`} alt="" width={640} height={400} sizes="(min-width: 640px) 220px, 46vw" unoptimized className="h-auto w-full motion-safe:transition-transform motion-safe:duration-300 motion-safe:group-hover:scale-[1.03]" />
                    <span aria-hidden="true" className="absolute start-1.5 top-1.5 rounded-full bg-white/90 px-2 py-0.5 text-[0.6875rem] font-semibold text-ink">
                      {t.lookExample}
                    </span>
                    {busy === look && (
                      <span className="absolute inset-0 flex items-center justify-center bg-white/70">
                        <Loader2 aria-hidden="true" className="size-6 animate-spin" />
                      </span>
                    )}
                  </span>
                  <span className="flex min-h-7 items-center justify-between gap-2 px-1 pb-0.5 text-sm font-medium">
                    {t.lookNames[look]}
                    {now && (
                      <span aria-hidden="true" className="inline-flex items-center gap-1 rounded-full bg-ink px-2 py-0.5 text-xs font-semibold text-white">
                        <Check className="size-3" />
                        {t.lookCurrent}
                      </span>
                    )}
                  </span>
                </button>
                {error?.look === look && (
                  <p ref={errorRef} role="alert" className="px-1 text-sm text-danger">
                    {error.text}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      </div>
    </dialog>
  );
}
