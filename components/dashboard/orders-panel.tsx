"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AlertTriangle, Check, ChevronRight, Phone } from "lucide-react";
import type { Messages } from "@/lib/i18n";
import type { Locale } from "@/lib/i18n/config";
import { format } from "@/lib/i18n/format";
import { itemPrice } from "@/lib/availability/price";
import { phoneLinks } from "@/lib/dashboard/phone";
import type { OwnerOrderJson } from "@/lib/orders/owner";
import type { OwnerOrderList } from "@/lib/orders/owner-list";
import { Confirm, Modal } from "./dialog";

type T = Messages["dashboard"]["orders"];
type Filter = keyof T["filters"];
type Action = OwnerOrderJson["actions"][number];
interface Event {
  at: string;
  actor: keyof T["actors"];
  kind: keyof T["kinds"];
  ref: string | null;
}

const FILTERS: Filter[] = ["open", "waiting", "done", "cancelled", "all"];
const chip = "inline-flex min-h-11 shrink-0 items-center rounded-full border px-3.5 text-sm font-medium transition-colors lg:min-h-9";
const button = "inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg px-4 text-sm font-semibold";
const say = (t: { en?: string; am?: string }, lang: Locale) => t[lang] || t.en || t.am || "";
const money = (o: Pick<OwnerOrderJson, "currency">, amountMinor: number, lang: Locale) => itemPrice({ amountMinor, currency: o.currency }, lang);

/**
 * Orders from the live site's basket: filter by status, open one for its lines, total, contact and
 * transaction ID, and move it on (Confirm payment, Ready, Delivered; Cancel asks first). Rendered
 * only once the site has had an order, with its first page from the server (nothing loads or moves
 * on arrival); filters fetch their page.
 */
export function OrdersPanel({ t, locale, projectId, initial }: { t: T; locale: Locale; projectId: string; initial: OwnerOrderList }) {
  const [filter, setFilter] = useState<Filter>("open");
  const [state, setState] = useState<OwnerOrderList>(initial);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const first = useRef(true);
  const actionsRef = useRef<HTMLDivElement>(null);
  const noteRef = useRef<HTMLParagraphElement>(null);
  /** After an action: focus the next action, else the note (the dialogs have closed by then). */
  const focusAfter = () => setTimeout(() => (actionsRef.current?.querySelector<HTMLElement>("button:not([aria-disabled])") ?? noteRef.current)?.focus(), 60);
  const [open, setOpen] = useState<{ order: OwnerOrderJson; events: Event[] } | null>(null);
  const [busy, setBusy] = useState<Action | null>(null);
  const [asking, setAsking] = useState(false);
  // An order whose transaction ID is also on another order: the owner ticks that one transfer pays both.
  const [reusedOk, setReusedOk] = useState(false);
  const [note, setNote] = useState<{ text: string; alert?: boolean } | null>(null);

  useEffect(() => {
    // The first page came with the page itself.
    if (first.current) {
      first.current = false;
      return;
    }
    let cancelled = false;
    setLoading(true);
    fetch(`/api/projects/${projectId}/orders?status=${filter}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("load"))))
      .then((d: OwnerOrderList) => {
        if (cancelled) return;
        setError(false);
        setState(d);
      })
      .catch(() => !cancelled && setError(true))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [projectId, filter, attempt]);

  const load = useCallback(
    async (number: string) => {
      const r = await fetch(`/api/projects/${projectId}/orders/${encodeURIComponent(number)}`).catch(() => null);
      if (!r?.ok) return false;
      const d = (await r.json()) as { order: OwnerOrderJson; events: Event[] };
      setOpen((was) => {
        if (was?.order.number !== number) setReusedOk(false);
        return d;
      });
      setState((s) => (s ? { ...s, orders: s.orders.map((o) => (o.number === number ? d.order : o)) } : s));
      return true;
    },
    [projectId],
  );

  async function act(action: Action) {
    if (!open || busy) return;
    const number = open.order.number;
    setBusy(action);
    setNote(null);
    const res = await fetch(`/api/projects/${projectId}/orders/${encodeURIComponent(number)}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(action === "confirm" ? { action, seenRef: open.order.txRef, ...(reusedOk ? { reusedOk: true } : {}) } : { action }) }).catch(() => null);
    setBusy(null);
    setAsking(false);
    await settle(res, action, number);
    // Once the order has re-rendered (and the cancel dialog has closed).
    focusAfter();
  }

  async function settle(res: Response | null, action: Action, number: string) {
    if (res?.ok) {
      await load(number);
      return setNote({ text: format(t.saved[action], { number }) });
    }
    if (res?.status === 409 && ((await res.clone().json().catch(() => ({}))) as { error?: string }).error === "ref_reused") {
      await load(number);
      return setNote({ text: t.reusedTick, alert: true });
    }
    // Moved on elsewhere (the bot, another tab): show where it is now.
    if (res?.status === 409 && (await load(number))) return setNote({ text: t.changed, alert: true });
    setNote({ text: t.failed, alert: true });
  }

  if (error)
    return (
      <section aria-labelledby="dash-orders-title" className="flex flex-col gap-3 rounded-2xl border border-line bg-white p-4 sm:p-6">
        <h2 id="dash-orders-title" className="text-base font-semibold">{t.title}</h2>
        <div role="alert" className="flex flex-col items-start gap-3">
          <p>{t.loadFailed}</p>
          <button type="button" onClick={() => setAttempt((a) => a + 1)} className={`${button} border border-line font-medium`}>{t.retry}</button>
        </div>
      </section>
    );
  const when = new Intl.DateTimeFormat(locale === "am" ? "am-ET" : "en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Addis_Ababa" });
  const o = open?.order;

  return (
    <section aria-labelledby="dash-orders-title" aria-busy={loading || undefined} className="flex flex-col gap-4 rounded-2xl border border-line bg-white p-4 sm:p-6">
      <h2 id="dash-orders-title" className="text-base font-semibold">{t.title}</h2>
      <p className="text-ink-muted">{t.intro}</p>
      <div role="group" aria-label={t.filterLabel} className="chips-scroll -mx-4 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:flex-wrap sm:px-0">
        {FILTERS.map((f) => (
          <button key={f} type="button" aria-pressed={filter === f} onClick={() => setFilter(f)} className={`${chip} ${filter === f ? "border-ink bg-ink text-white" : "border-line bg-white text-ink hover:bg-sunken"}`}>
            {t.filters[f]}
          </button>
        ))}
      </div>
      {state.blocked > 0 && (
        <p className="flex items-start gap-2 rounded-xl border border-warning p-3 text-sm">
          <AlertTriangle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          {format(t.blocked, { n: state.blocked })}
        </p>
      )}
      <p role={note?.alert ? "alert" : "status"} className={note?.alert ? "text-danger" : "sr-only"}>{note?.text}</p>
      {state.orders.length === 0 ? (
        <div className="flex flex-col items-start gap-3 rounded-xl border border-dashed border-line p-4">
          <p className="text-ink-muted">{t.empty}</p>
          {filter !== "all" && <button type="button" onClick={() => setFilter("all")} className={`${button} border border-line font-medium`}>{t.showAll}</button>}
        </div>
      ) : (
        <ul className={`flex flex-col divide-y divide-line transition-opacity ${loading ? "opacity-60" : ""}`}>
          {state.orders.map((x) => {
            const count = x.lines.reduce((n, l) => n + l.qty, 0);
            return (
              <li key={x.number}>
                <button type="button" onClick={() => void load(x.number).then((ok) => !ok && setNote({ text: t.failed, alert: true }))} className={`flex min-h-16 w-full items-center gap-3 py-2 text-start hover:bg-sunken ${x.status === "placed" || x.status === "payment_claimed" ? "border-s-4 border-s-coral ps-3" : "ps-0"}`}>
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      {/* Named by what it shows (the number first); screen readers hear what the button does. */}
                      <span className="sr-only">{t.openPrefix} </span>
                      <span className="font-semibold tabular-nums">{x.number}</span>
                      <Badge status={x.status} t={t} />
                    </span>
                    <span className="text-sm text-ink-muted [overflow-wrap:anywhere]">
                      {[count === 1 ? t.items1 : format(t.itemsN, { n: count }), x.name, when.format(new Date(x.createdAt))].filter(Boolean).join(" · ")}
                    </span>
                    {x.usedOn.length > 0 && (
                      <span className="flex items-center gap-1 text-sm font-semibold text-danger">
                        <AlertTriangle aria-hidden="true" className="size-4 shrink-0" />
                        {format(t.reused, { numbers: x.usedOn.join(", ") })}
                      </span>
                    )}
                  </span>
                  <span className="shrink-0 font-semibold tabular-nums">{money(x, x.totalMinor, locale)}</span>
                  <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-ink-muted rtl:rotate-180" />
                </button>
              </li>
            );
          })}
        </ul>
      )}

      <Modal open={Boolean(o)} onClose={() => setOpen(null)} title={o ? format(t.detailTitle, { number: o.number }) : ""} closeLabel={t.close} labelId="dash-order-title" wide>
        {o && open && (
          <div className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center gap-2">
              <Badge status={o.status} t={t} />
              <time dateTime={o.createdAt} className="text-sm text-ink-muted">{when.format(new Date(o.createdAt))}</time>
            </div>
            <div>
              <h3 className="sr-only">{t.items}</h3>
              <ul className="flex flex-col divide-y divide-line border-y border-line">
                {o.lines.map((l) => (
                  <li key={l.key} className="flex items-baseline gap-3 py-2">
                    <span className="tabular-nums text-ink-muted">{l.qty} ×</span>
                    <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{say(l.name, locale) || l.key}</span>
                    <span className="shrink-0 tabular-nums">{money(o, l.unitMinor * l.qty, locale)}</span>
                  </li>
                ))}
              </ul>
              <p className="flex justify-between pt-2 font-semibold">
                <span>{t.total}</span>
                <span className="tabular-nums">{money(o, o.totalMinor, locale)}</span>
              </p>
            </div>
            <dl className="grid gap-x-4 gap-y-1 sm:grid-cols-[max-content_1fr]">
              {o.method === "delivery" ? <Row label={t.deliverTo} value={o.address ?? "—"} /> : <Row label={t.method} value={t.pickup} />}
              {o.name && <Row label={t.name} value={o.name} />}
              {o.phone && <Row label={t.phone} value={o.phone} />}
              {o.note && <Row label={t.note} value={o.note} />}
              <Row label={t.paidWith} value={o.txRef ? format(t.claimRow, { method: t.txMethods[o.txMethod ?? "other"], ref: o.txRef, total: money(o, o.totalMinor, locale) }) : t.noClaim} strong={Boolean(o.txRef)} />
            </dl>
            {o.usedOn.length > 0 && (
              <div role="note" className="flex flex-col gap-2 rounded-xl border-2 border-danger p-3">
                <p className="flex items-start gap-2 font-semibold">
                  <AlertTriangle aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-danger" />
                  {format(t.reusedLong, { numbers: o.usedOn.join(", ") })}
                </p>
                {o.actions.includes("confirm") && (
                  <label className="flex min-h-11 cursor-pointer items-center gap-3">
                    <input type="checkbox" checked={reusedOk} onChange={(e) => setReusedOk(e.target.checked)} className="size-5 shrink-0" />
                    <span>{format(t.reusedConfirm, { total: money(o, o.totalMinor, locale) })}</span>
                  </label>
                )}
              </div>
            )}
            {o.anonymised && <p className="text-sm text-ink-muted">{t.anonymised}</p>}
            {o.status === "payment_claimed" && o.txRef && (
              <p className="rounded-xl bg-sunken p-3 font-medium">{format(t.checkBefore, { method: t.txMethods[o.txMethod ?? "other"], total: money(o, o.totalMinor, locale), ref: o.txRef })}</p>
            )}
            <div ref={actionsRef} className="flex flex-wrap gap-2">
              {o.actions.filter((a) => a !== "cancel").map((a, i) => (
                <button key={a} type="button" onClick={() => void (a === "confirm" && o.usedOn.length > 0 && !reusedOk ? setNote({ text: t.reusedTick, alert: true }) : act(a))} aria-disabled={busy !== null || (a === "confirm" && o.usedOn.length > 0 && !reusedOk) || undefined} className={`${button} aria-disabled:opacity-60 ${i === 0 ? "bg-ink text-white hover:bg-ink-hover" : "border border-line bg-white text-ink hover:bg-sunken"}`}>
                  {a === "confirm" && <Check aria-hidden="true" className="size-4" />}
                  {/* No transfer claimed (cash, pay on pickup): the owner confirms the order, not a payment. */}
                  {a === "confirm" && !o.txRef ? t.actions.confirmOrder : t.actions[a]}
                </button>
              ))}
              {o.phone && phoneLinks(o.phone) && (
                <a href={phoneLinks(o.phone)!.tel} className={`${button} border border-line bg-white font-medium text-ink hover:bg-sunken`}>
                  <Phone aria-hidden="true" className="size-4" />
                  {t.call}
                </a>
              )}
              {o.actions.includes("cancel") && (
                <button type="button" onClick={() => setAsking(true)} className={`${button} font-medium text-danger underline underline-offset-4 sm:ms-auto`}>
                  {t.actions.cancel}
                </button>
              )}
            </div>
            <p ref={noteRef} tabIndex={-1} role={note?.alert ? "alert" : "status"} className={`focus:outline-none ${note?.alert ? "text-danger" : "text-ink-muted"}`}>{note?.text}</p>
            <details>
              <summary className="inline-flex min-h-11 min-w-11 cursor-pointer items-center text-sm font-medium underline underline-offset-4">{t.history}</summary>
              <ol className="flex flex-col gap-1 pt-2 text-sm">
                {open.events.map((e, i) => (
                  <li key={i} className="flex flex-wrap gap-x-2">
                    <time dateTime={e.at} className="tabular-nums text-ink-muted">{when.format(new Date(e.at))}</time>
                    <span>
                      {t.actors[e.actor]}: {t.kinds[e.kind]}
                      {e.ref && <span className="font-semibold"> ({e.ref})</span>}
                    </span>
                  </li>
                ))}
              </ol>
            </details>
          </div>
        )}
      </Modal>
      <Confirm
        open={asking && Boolean(o)}
        onClose={() => setAsking(false)}
        onConfirm={() => void act("cancel")}
        title={o ? format(t.cancelTitle, { number: o.number }) : ""}
        body={t.cancelBody}
        confirmLabel={t.cancelConfirm}
        cancelLabel={t.keep}
        closeLabel={t.close}
        danger
        busy={busy !== null}
        labelId="dash-order-cancel-title"
      />
    </section>
  );
}

function Row({ label, value, strong = false }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="contents">
      <dt className="text-sm font-medium text-ink-muted sm:text-base">{label}</dt>
      <dd className={`min-w-0 [overflow-wrap:anywhere] ${strong ? "font-semibold" : ""}`}>{value}</dd>
    </div>
  );
}

function Badge({ status, t }: { status: OwnerOrderJson["status"]; t: T }) {
  const style =
    status === "placed" || status === "payment_claimed" ? "bg-coral-soft text-ink"
    : status === "cancelled" ? "border border-line text-ink-muted line-through"
    : status === "delivered" ? "border border-line text-ink-muted"
    : "border border-ink text-ink";
  return <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-sm font-semibold ${style}`}>{t.status[status]}</span>;
}
