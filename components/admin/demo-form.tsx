"use client";

import { useActionState, useEffect, useRef } from "react";
import { useFormStatus } from "react-dom";
import type { Messages } from "@/lib/i18n";
import { manageDemo, type DemoState } from "@/app/[lang]/admin/demo-actions";

type Op = "extend" | "end" | "give";

function Submit({ op, label, working, confirm, danger }: { op: Op; label: string; working: string; confirm?: string; danger?: boolean }) {
  const { pending, data } = useFormStatus();
  return (
    <button
      name="op"
      value={op}
      aria-disabled={pending}
      onClick={(e) => {
        if (pending) return e.preventDefault();
        // "Give" with no account entered: no question first; the server says what's missing.
        const account = op === "give" ? String((e.currentTarget.form?.elements.namedItem("account") as HTMLInputElement | null)?.value ?? "").trim() : "";
        if (op === "give" && !account) return;
        if (confirm && !window.confirm(confirm.replace("{account}", account))) e.preventDefault();
      }}
      className={`min-h-11 pointer-fine:min-h-9 rounded-lg px-4 font-medium aria-disabled:opacity-50 ${danger ? "border border-destructive text-destructive hover:bg-coral-soft" : "border border-line hover:border-faint"}`}
    >
      {pending && data?.get("op") === op ? working : label}
    </button>
  );
}

/** One demo's admin buttons: another week, rest it now, or give it to the owner's account. */
export function DemoForm({ t, siteId, lang, resting }: { t: Messages["admin"]["demos"]; siteId: string; lang: string; resting: boolean }) {
  const [state, action] = useActionState<DemoState, FormData>(manageDemo, { status: "idle" });
  const accountRef = useRef<HTMLInputElement>(null);
  const errorRef = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (state.status === "account_required") accountRef.current?.focus();
    else if (state.status !== "idle") errorRef.current?.focus();
  }, [state]);
  const accountError = `demo-account-error-${siteId}`;
  return (
    <form action={action} className="flex flex-col gap-3">
      <input type="hidden" name="siteId" value={siteId} />
      <input type="hidden" name="lang" value={lang} />
      <div className="flex flex-wrap gap-2">
        <Submit op="extend" label={resting ? t.reopen : t.extend} working={t.working} />
        {!resting && <Submit op="end" label={t.end} working={t.working} confirm={t.endConfirm} />}
      </div>
      <div className="flex flex-col gap-1 rounded-lg bg-paper p-3">
        <label htmlFor={`demo-account-${siteId}`} className="font-medium">{t.giveLabel}</label>
        <p id={`demo-account-hint-${siteId}`} className="text-sm text-ink-muted">{t.giveHint}</p>
        <div className="flex flex-wrap gap-2">
          <input
            ref={accountRef}
            id={`demo-account-${siteId}`}
            name="account"
            maxLength={200}
            autoComplete="off"
            aria-invalid={state.status === "account_required" || undefined}
            aria-describedby={state.status === "account_required" ? `demo-account-hint-${siteId} ${accountError}` : `demo-account-hint-${siteId}`}
            className="min-h-11 pointer-fine:min-h-9 min-w-0 flex-1 rounded-lg border border-input bg-white px-3 text-base pointer-fine:text-sm aria-invalid:border-destructive"
          />
          <Submit op="give" label={t.give} working={t.working} confirm={t.giveConfirm} danger />
        </div>
        {state.status === "account_required" && <p id={accountError} role="alert" className="text-destructive">{t.accountRequired}</p>}
      </div>
      {(state.status === "forbidden" || state.status === "invalid") && (
        <p ref={errorRef} tabIndex={-1} role="alert" className="text-destructive">{state.status === "forbidden" ? t.forbidden : t.failed}</p>
      )}
    </form>
  );
}
