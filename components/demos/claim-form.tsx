"use client";

import { useEffect, useRef, useState } from "react";
import type { Messages } from "@/lib/i18n";

type State = { kind: "idle" | "sending" } | { kind: "sent"; repeat: boolean } | { kind: "error"; code: string };

/** Name, phone and an optional note; an admin calls back. */
export function ClaimForm({ t, slug, lang, home }: { t: Messages["claim"]; slug: string; lang: "en" | "am"; home: string }) {
  const [state, setState] = useState<State>({ kind: "idle" });
  const nameRef = useRef<HTMLInputElement>(null);
  const phoneRef = useRef<HTMLInputElement>(null);
  const sentRef = useRef<HTMLParagraphElement>(null);
  const errorRef = useRef<HTMLParagraphElement>(null);
  const code = state.kind === "error" ? state.code : null;
  const message = code ? ((t.errors as Record<string, string>)[code] ?? t.errors.failed) : null;

  useEffect(() => {
    if (state.kind === "sent") sentRef.current?.focus();
    if (code === "name") nameRef.current?.focus();
    if (code === "phone") phoneRef.current?.focus();
    if (code && code !== "name" && code !== "phone") errorRef.current?.focus();
  }, [state, code]);

  if (state.kind === "sent")
    return (
      <div className="flex flex-col items-start gap-4">
        <p ref={sentRef} tabIndex={-1} role="status" className="w-full rounded-lg border border-lagoon bg-white px-4 py-3 text-lg font-medium text-lagoon">
          {state.repeat ? t.repeat : t.sent}
        </p>
        <a href={home} className="inline-flex min-h-11 items-center rounded-lg px-4 font-medium text-ink underline underline-offset-4">
          {t.backHome}
        </a>
      </div>
    );

  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (state.kind === "sending") return;
    const data = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    if ((data.name ?? "").trim().length < 2) return setState({ kind: "error", code: "name" });
    if ((data.phone ?? "").trim().length < 7) return setState({ kind: "error", code: "phone" });
    setState({ kind: "sending" });
    const body = { slug, lang, name: data.name, phone: data.phone, ...(data.note?.trim() ? { note: data.note } : {}) };
    const res = await fetch("/api/claims", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
    const d = res ? await res.json().catch(() => ({})) : {};
    setState(res?.ok ? { kind: "sent", repeat: d.repeat === true } : { kind: "error", code: typeof d.error === "string" ? d.error : "failed" });
  };

  const field = "min-h-11 rounded-lg border border-input px-3 text-base aria-invalid:border-destructive";
  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-5">
      <div className="flex flex-col gap-1">
        <label htmlFor="claim-name" className="font-medium">{t.nameLabel}</label>
        <input ref={nameRef} id="claim-name" name="name" maxLength={80} autoComplete="name" aria-invalid={code === "name" || undefined} aria-describedby={code === "name" ? "claim-name-error" : undefined} className={field} />
        {code === "name" && <p id="claim-name-error" role="alert" className="text-destructive">{message}</p>}
      </div>
      <div className="flex flex-col gap-1">
        <label htmlFor="claim-phone" className="font-medium">{t.phoneLabel}</label>
        <input ref={phoneRef} id="claim-phone" name="phone" type="tel" inputMode="tel" maxLength={20} autoComplete="tel" aria-invalid={code === "phone" || undefined} aria-describedby={code === "phone" ? "claim-phone-hint claim-phone-error" : "claim-phone-hint"} className={field} />
        <p id="claim-phone-hint" className="text-ink-muted">{t.phoneHint}</p>
        {code === "phone" && <p id="claim-phone-error" role="alert" className="text-destructive">{message}</p>}
      </div>
      <div className="flex flex-col gap-1">
        <label htmlFor="claim-note" className="font-medium">{t.noteLabel}</label>
        <textarea id="claim-note" name="note" maxLength={500} rows={3} className="rounded-lg border border-input px-3 py-2 text-base" />
      </div>
      {code && code !== "name" && code !== "phone" && (
        <p ref={errorRef} tabIndex={-1} role="alert" className="rounded-lg bg-coral-soft px-4 py-3 text-destructive">{message}</p>
      )}
      <button type="submit" aria-disabled={state.kind === "sending"} className="min-h-12 rounded-lg bg-coral px-5 font-medium text-on-coral hover:bg-coral-hover aria-disabled:opacity-50">
        {state.kind === "sending" ? t.sending : t.submit}
      </button>
      <p className="text-sm text-ink-muted">{t.privacy}</p>
    </form>
  );
}
