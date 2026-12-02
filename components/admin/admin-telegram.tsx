"use client";

import { useCallback, useEffect, useState } from "react";
import { Send } from "lucide-react";
import type { Messages } from "@/lib/i18n";
import type { Locale } from "@/lib/i18n/config";
import { format } from "@/lib/i18n/format";

type Status = { linked: boolean; alerts: boolean; username: string | null } | "error" | "unavailable" | null;

const read = async (): Promise<Status> => {
  const res = await fetch("/api/admin/telegram").catch(() => null);
  if (res?.status === 503) return "unavailable";
  return res?.ok ? ((await res.json()) as Status) : "error";
};

const button = "inline-flex min-h-11 w-fit items-center gap-2 rounded-lg px-4 font-medium aria-disabled:opacity-50 pointer-fine:min-h-9";

/** Admin → Settings: the admin's own Telegram for admin alerts (feedback, payments, special sections). */
export function AdminTelegram({ t, locale, bot }: { t: Messages["admin"]; locale: Locale; bot: string }) {
  const [status, setStatus] = useState<Status>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);

  const load = useCallback(async () => setStatus(await read()), []);
  useEffect(() => {
    let live = true;
    void read().then((s) => live && setStatus(s));
    return () => {
      live = false;
    };
  }, []);

  // After the admin opens Telegram, check now and then until the alerts are on.
  const waiting = Boolean(url) && !(status && typeof status === "object" && status.alerts);
  useEffect(() => {
    if (!waiting) return;
    const id = setInterval(() => void load(), 3000);
    return () => clearInterval(id);
  }, [waiting, load]);

  const change = async (on: boolean) => {
    if (busy) return;
    setBusy(true);
    setError(false);
    const res = await fetch("/api/admin/telegram", on ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ locale }) } : { method: "DELETE" }).catch(() => null);
    const d = res?.ok ? ((await res.json()) as { url?: string; alerts?: boolean }) : null;
    setBusy(false);
    if (!d) return setError(true);
    if (d.url) {
      setUrl(d.url);
      window.open(d.url, "_blank", "noopener,noreferrer");
    }
    await load();
  };

  const who = status && typeof status === "object" && status.username ? ` (@${status.username})` : "";
  return (
    <section aria-labelledby="admin-tg-title" className="flex flex-col gap-3">
      <h2 id="admin-tg-title" className="text-base font-semibold">{t.adminTgTitle}</h2>
      <p className="text-ink-muted">{t.adminTgHint}</p>
      {error && <p role="alert" className="text-destructive">{t.adminTgFailed}</p>}
      {status === null ? (
        <p role="status" className="text-ink-muted">{t.adminTgLoading}</p>
      ) : status === "unavailable" ? (
        <p role="status">{t.adminTgUnavailable}</p>
      ) : status === "error" ? (
        <p role="alert">{t.adminTgFailed}</p>
      ) : status.alerts ? (
        <>
          <p role="status" className="font-medium">{format(t.adminTgOn, { who })}</p>
          <button type="button" onClick={() => void change(false)} aria-disabled={busy} className={`${button} border border-line hover:border-faint`}>
            {t.adminTgTurnOff}
          </button>
        </>
      ) : (
        <>
          <p role="status">{status.linked ? format(t.adminTgLinkedOff, { who }) : t.adminTgOff}</p>
          <button type="button" onClick={() => void change(true)} aria-disabled={busy} className={`${button} bg-ink text-white hover:bg-ink-hover`}>
            <Send aria-hidden="true" className="size-4" /> {status.linked ? t.adminTgTurnOn : t.adminTgConnect}
          </button>
          {url && (
            <p className="text-ink-muted">
              {format(t.adminTgOpenHint, { bot })}{" "}
              <a href={url} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center font-medium text-ink underline underline-offset-4 pointer-fine:min-h-9">
                {t.adminTgOpenLink}
              </a>
            </p>
          )}
        </>
      )}
    </section>
  );
}
