"use client";

import { useCallback, useEffect, useState } from "react";
import { Send } from "lucide-react";
import type { Messages } from "@/lib/i18n";
import type { Locale } from "@/lib/i18n/config";
import { format } from "@/lib/i18n/format";

type Status = { linked: boolean; alerts: boolean; username: string | null } | "error" | "unavailable" | null;

/** How long a link is waited for (the code itself lasts 15 minutes). */
const WAIT_MS = 10 * 60_000;

const read = async (): Promise<Status> => {
  const res = await fetch("/api/admin/telegram").catch(() => null);
  if (res?.status === 503) return "unavailable";
  return res?.ok ? ((await res.json()) as Status) : "error";
};

const button = "inline-flex min-h-11 w-fit items-center gap-2 rounded-lg px-4 font-medium aria-disabled:opacity-50 pointer-fine:min-h-9";
const primary = `${button} bg-ink text-white hover:bg-ink-hover`;
const secondary = `${button} border border-line hover:border-faint`;

/** Admin → Settings: the admin's own Telegram for admin alerts (feedback, payments, special sections). */
export function AdminTelegram({ t, locale, bot }: { t: Messages["admin"]; locale: Locale; bot: string }) {
  const [status, setStatus] = useState<Status>(null);
  const [link, setLink] = useState<{ url: string; at: number } | null>(null);
  const [expired, setExpired] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);

  const load = useCallback(async () => {
    const s = await read();
    setStatus(s);
    // Done waiting once the alerts are on.
    if (s && typeof s === "object" && s.alerts) setLink(null);
  }, []);
  useEffect(() => {
    let live = true;
    void read().then((s) => live && setStatus(s));
    return () => {
      live = false;
    };
  }, []);

  // After the admin opens Telegram, check now and then until the alerts are on, or the link is too old.
  useEffect(() => {
    if (!link) return;
    const id = setInterval(() => {
      if (Date.now() - link.at > WAIT_MS) {
        setLink(null);
        setExpired(true);
        return;
      }
      void load();
    }, 3000);
    return () => clearInterval(id);
  }, [link, load]);

  const change = async (on: boolean) => {
    if (busy) return;
    setBusy(true);
    setError(false);
    setExpired(false);
    // Opened now, while the press still counts as the admin's own (pop-up blockers); filled in below.
    const tab = on && !(status && typeof status === "object" && status.linked) ? window.open("", "_blank") : null;
    const res = await fetch("/api/admin/telegram", on ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ locale }) } : { method: "DELETE" }).catch(() => null);
    const d = res?.ok ? ((await res.json()) as { url?: string; alerts?: boolean }) : null;
    setBusy(false);
    if (d?.url) {
      if (tab) {
        tab.opener = null;
        tab.location.href = d.url;
      }
      setLink({ url: d.url, at: Date.now() });
    } else {
      tab?.close();
      setLink(null);
    }
    if (!d) return setError(true);
    await load();
  };

  const who = status && typeof status === "object" && status.username ? ` (@${status.username})` : "";
  return (
    <section aria-labelledby="admin-tg-title" className="flex flex-col gap-3">
      <h2 id="admin-tg-title" className="text-base font-semibold">{t.adminTgTitle}</h2>
      <p className="text-ink-muted">{t.adminTgHint}</p>
      {error && <p role="alert" className="text-destructive">{t.adminTgFailed}</p>}
      {status === null ? (
        <div role="status">
          <span className="sr-only">{t.adminTgLoading}</span>
          <div aria-hidden="true" className="h-20 animate-pulse rounded-xl bg-line" />
        </div>
      ) : status === "unavailable" ? (
        <p role="status">{t.adminTgUnavailable}</p>
      ) : status === "error" ? (
        <>
          <p role="alert">{t.adminTgFailed}</p>
          <button type="button" onClick={() => void load()} className={secondary}>{t.adminTgRetry}</button>
        </>
      ) : status.alerts ? (
        <>
          <p role="status" className="font-medium">{format(t.adminTgOn, { who })}</p>
          <button type="button" onClick={() => void change(false)} aria-disabled={busy} className={secondary}>
            {t.adminTgTurnOff}
          </button>
        </>
      ) : link ? (
        <>
          <p role="status" className="font-medium">{t.adminTgWaiting}</p>
          <p className="text-ink-muted">
            {format(t.adminTgOpenHint, { bot })}{" "}
            <a href={link.url} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center font-semibold text-ink underline underline-offset-4 pointer-fine:min-h-9">
              {t.adminTgOpenLink}
            </a>
          </p>
          <button type="button" onClick={() => void change(true)} aria-disabled={busy} className={secondary}>
            {t.adminTgNewLink}
          </button>
        </>
      ) : (
        <>
          <p role="status">{expired ? t.adminTgExpired : status.linked ? format(t.adminTgLinkedOff, { who }) : t.adminTgOff}</p>
          <button type="button" onClick={() => void change(true)} aria-disabled={busy} className={primary}>
            <Send aria-hidden="true" className="size-4" /> {status.linked ? t.adminTgTurnOn : t.adminTgConnect}
          </button>
        </>
      )}
    </section>
  );
}
