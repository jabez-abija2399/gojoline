import { createContext, useContext, useEffect, useId, useMemo, useReducer, useRef, useState, type ReactNode } from "react";
import { useSite } from "../lib/context";
import { formatPrice, uiText } from "../lib/i18n";
import { publishMeta } from "../lib/meta";
import { formatTotals, itemCount, lineKey, parseSavedOrder, orderingOn, orderLinks, orderMessage, orderReducer, type OrderDetails, type OrderLine, type OrderMethod } from "../lib/order";
import type { Price, Text } from "../lib/types";
import { hasStickyActions } from "../sections/StickyActions";
import { Icon } from "./Icon";

/** The basket's own small controls (not content icons owners pick from). */
const uiPaths = { plus: ["M5 12h14", "M12 5v14"], minus: ["M5 12h14"], x: ["M18 6 6 18", "m6 6 12 12"], send: ["M14.5 21.7a.5.5 0 0 0 .9-.1l6.5-19a.5.5 0 0 0-.6-.6l-19 6.5a.5.5 0 0 0-.1.9l7.9 3.2a2 2 0 0 1 1.1 1.1z", "m21.9 2.1-10.9 10.9"] };
function UiIcon({ name, className = "" }: { name: keyof typeof uiPaths; className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className={className}>
      {uiPaths[name].map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  );
}

/** The form the dashboard lists orders under (registered at publish when ordering is on). */
export const ORDER_FORM_ID = "web-order";

interface OrderContextValue {
  on: boolean;
  lines: OrderLine[];
  add: (name: string, price: Price) => void;
  setQty: (key: string, qty: number) => void;
  clear: () => void;
  open: () => void;
}

/** Words for the screen-reader status line after each basket change. */
function summary(lines: OrderLine[], lang: "en" | "am"): string {
  const n = itemCount(lines);
  return n === 0 ? uiText("orderEmptyShort", lang) : `${n === 1 ? uiText("oneItem", lang) : uiText("itemsInOrder", lang).replace("{n}", String(n))}, ${formatTotals(lines, lang)}`;
}

const OrderContext = createContext<OrderContextValue | null>(null);

const storageKey = (site: string) => `gojo-order:${site}`;

function load(site: string): OrderLine[] {
  try {
    return parseSavedOrder(sessionStorage.getItem(storageKey(site)));
  } catch {
    return [];
  }
}

/** Basket for the whole site: kept while the visitor moves between pages (this tab only). */
export function OrderProvider({ children }: { children: ReactNode }) {
  const { site, lang } = useSite();
  const on = orderingOn(site);
  const id = site.name.en ?? site.name.am ?? "site";
  const [lines, dispatch] = useReducer(orderReducer, []);
  const [sheet, setSheet] = useState(false);
  const [said, setSaid] = useState<{ text: string; after: OrderLine[] | null }>({ text: "", after: null });
  const loaded = useRef(false);

  // Read the saved basket after the first render, so the prerendered page and the first paint match.
  useEffect(() => {
    if (!on) return;
    dispatch({ type: "load", lines: load(id) });
    loaded.current = true;
  }, [on, id]);
  useEffect(() => {
    if (!loaded.current) return;
    try {
      sessionStorage.setItem(storageKey(id), JSON.stringify(lines));
    } catch {
      // Private mode or storage off: the basket still works on this page.
    }
    // Room at the bottom of the page for the basket pill (order.css), only while it shows.
    document.documentElement.toggleAttribute("data-basket", lines.length > 0);
  }, [lines, id]);

  const value = useMemo<OrderContextValue>(() => {
    const tell = (text: string) => setSaid({ text, after: null });
    return {
      on,
      lines,
      add: (name, price) => {
        dispatch({ type: "add", line: { key: lineKey(name, price), name, price } });
        tell(uiText("addedItem", lang).replace("{item}", name));
      },
      setQty: (key, qty) => {
        const line = lines.find((l) => l.key === key);
        dispatch({ type: "set", key, qty });
        if (line) tell(qty <= 0 ? uiText("removedItem", lang).replace("{item}", line.name) : `${line.name}: ${Math.min(qty, 99)}`);
      },
      clear: () => {
        dispatch({ type: "clear" });
        tell(uiText("orderEmptyShort", lang));
      },
      open: () => setSheet(true),
    };
  }, [on, lines, lang]);

  return (
    <OrderContext.Provider value={value}>
      {children}
      {on && (
        <>
          <OrderBar />
          <OrderSheet open={sheet} onClose={() => setSheet(false)} />
          {/* Always present, so each change is read out: what changed, then the basket. */}
          <p role="status" className="sr-only">
            {said.text ? `${said.text}. ${summary(lines, lang)}` : ""}
          </p>
        </>
      )}
    </OrderContext.Provider>
  );
}

export function useOrder(): OrderContextValue | null {
  return useContext(OrderContext);
}

/** "Add" beside a priced item, then − 2 + once it is in the basket. Focus stays on the item. */
export function AddToOrder({ name, price, className = "" }: { name: Text; price: Price; className?: string }) {
  const order = useOrder();
  const { text, lang } = useSite();
  const addRef = useRef<HTMLButtonElement>(null);
  const focus = useRef<"plus" | "add" | null>(null);
  const label = text(name);
  const line = order?.lines.find((l) => l.key === lineKey(label, price));
  useEffect(() => {
    if (!line && focus.current === "add") {
      focus.current = null;
      addRef.current?.focus();
    }
  }, [line]);
  if (!order?.on) return null;
  if (line)
    return (
      <Stepper
        line={line}
        className={className}
        focusPlus={focus.current === "plus"}
        onFocused={() => (focus.current = null)}
        onRemove={() => (focus.current = "add")}
      />
    );
  const visible = uiText("add", lang);
  return (
    <button
      ref={addRef}
      type="button"
      className={`order-add ${className}`}
      onClick={() => {
        focus.current = "plus";
        order.add(label, price);
      }}
      aria-label={uiText("addItem", lang).replace("{add}", visible).replace("{item}", label)}
    >
      <UiIcon name="plus" className="size-4" />
      <span aria-hidden="true">{visible}</span>
    </button>
  );
}

function Stepper({ line, className = "", focusPlus = false, onFocused, onRemove }: { line: OrderLine; className?: string; focusPlus?: boolean; onFocused?: () => void; onRemove?: () => void }) {
  const order = useOrder()!;
  const { lang } = useSite();
  const plusRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (focusPlus) {
      plusRef.current?.focus();
      onFocused?.();
    }
  }, [focusPlus, onFocused]);
  return (
    <span role="group" aria-label={line.name} className={`order-stepper ${className}`}>
      <button
        type="button"
        onClick={() => {
          if (line.qty === 1) onRemove?.();
          order.setQty(line.key, line.qty - 1);
        }}
        aria-label={uiText("less", lang).replace("{item}", line.name)}
      >
        <UiIcon name="minus" className="size-4" />
      </button>
      <span className="tabular-nums">{line.qty}</span>
      <button ref={plusRef} type="button" onClick={() => order.setQty(line.key, line.qty + 1)} aria-label={uiText("more", lang).replace("{item}", line.name)}>
        <UiIcon name="plus" className="size-4" />
      </button>
    </span>
  );
}

/** A pill at the bottom once something is in the basket: count, total, and the way to finish. */
function OrderBar() {
  const order = useOrder()!;
  const { site, lang } = useSite();
  const n = itemCount(order.lines);
  if (n === 0) return null;
  return (
    <div className={`order-bar ${hasStickyActions(site) ? "above-actions" : ""}`}>
      <button type="button" className="order-bar-button" onClick={order.open}>
        <span className="order-bar-count" aria-hidden="true">
          {n}
        </span>
        <span className="flex-1 text-start">{uiText("viewOrder", lang)}</span>
        <span className="sr-only">, {n === 1 ? uiText("oneItem", lang) : uiText("itemsInOrder", lang).replace("{n}", String(n))}, </span>
        <span className="tabular-nums">{formatTotals(order.lines, lang)}</span>
      </button>
    </div>
  );
}

/** The basket as a sheet: change amounts, choose pickup or delivery, then send it in a chat. */
function OrderSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const order = useOrder()!;
  const { site, text, lang } = useSite();
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [details, setDetails] = useState<OrderDetails>({ method: "pickup", name: "", address: "", note: "" });
  const [sent, setSent] = useState(false);
  const [copied, setCopied] = useState(false);
  const listRef = useRef<HTMLUListElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  /** The row whose last one was just taken out: focus moves to the row that took its place. */
  const removedAt = useRef<number | null>(null);
  useEffect(() => {
    const i = removedAt.current;
    if (i === null) return;
    removedAt.current = null;
    const rows = listRef.current?.querySelectorAll<HTMLElement>(".order-stepper");
    const row = rows?.[Math.min(i, rows.length - 1)];
    (row?.querySelector<HTMLButtonElement>("button") ?? headingRef.current)?.focus();
  }, [order.lines]);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      setSent(false);
      d.showModal();
    }
    if (!open && d.open) d.close();
  }, [open]);

  const delivery = Boolean(site.ordering?.delivery);
  const method: OrderMethod = delivery ? details.method : "pickup";
  const message = orderMessage(order.lines, { ...details, method }, text(site.name), lang);
  const links = orderLinks(site.business, message);
  const empty = order.lines.length === 0;

  function record(channel: "telegram" | "whatsapp") {
    setSent(true);
    if (!publishMeta.dataApiUrl || !publishMeta.siteId || !publishMeta.siteKey) return;
    const answers = {
      items: order.lines.map((l) => `${l.qty} × ${l.name}`).join("\n").slice(0, 2000),
      total: formatTotals(order.lines, lang).slice(0, 300),
      method: `${method}, ${channel}`,
      name: details.name.trim().slice(0, 300),
      address: method === "delivery" ? details.address.trim().slice(0, 2000) : "",
      note: details.note.trim().slice(0, 2000),
    };
    // Also in the owner's dashboard, in case the chat message is never sent. Best effort.
    void fetch(`${publishMeta.dataApiUrl}/api/public/sites/${publishMeta.siteId}/forms/${ORDER_FORM_ID}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Site-Key": publishMeta.siteKey },
      body: JSON.stringify({ answers, lang, _hp: "", _ms: 60_000 }),
      keepalive: true,
    }).catch(() => undefined);
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(message);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard blocked: the message is still in the chat links.
    }
  }

  return (
    <dialog ref={ref} className="order-sheet" aria-labelledby={titleId} onClose={onClose} onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="order-sheet-body">
        <div className="flex items-center justify-between gap-3">
          <h2 ref={headingRef} id={titleId} tabIndex={-1} className="font-heading text-2xl font-bold focus:outline-none">
            {uiText("yourOrder", lang)}
          </h2>
          <button type="button" className="order-icon-button" onClick={onClose} aria-label={uiText("close", lang)}>
            <UiIcon name="x" className="size-5" />
          </button>
        </div>

        {empty ? (
          <p className="text-muted">{uiText("orderEmpty", lang)}</p>
        ) : (
          <>
            <ul ref={listRef} className="order-lines">
              {order.lines.map((l, i) => (
                <li key={l.key}>
                  <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{l.name}</span>
                  <Stepper line={l} onRemove={() => (removedAt.current = i)} />
                  <span className="w-24 shrink-0 text-end font-semibold tabular-nums">{formatPrice({ ...l.price, amountMinor: l.price.amountMinor * l.qty }, lang)}</span>
                </li>
              ))}
            </ul>
            <p className="order-total">
              <span>{uiText("total", lang)}</span>
              <span className="tabular-nums">{formatTotals(order.lines, lang)}</span>
            </p>

            {delivery && (
              <fieldset className="order-choice">
                <legend className="sr-only">{uiText("howToGet", lang)}</legend>
                {(["pickup", "delivery"] as const).map((m) => (
                  <label key={m}>
                    <input type="radio" name="order-method" checked={details.method === m} onChange={() => setDetails((d) => ({ ...d, method: m }))} />
                    <span>{uiText(m, lang)}</span>
                  </label>
                ))}
              </fieldset>
            )}

            <div className="grid gap-3">
              {method === "delivery" && (
                <Field label={uiText("deliverTo", lang)}>
                  {(id) => <textarea id={id} rows={2} maxLength={300} placeholder={uiText("deliverHint", lang)} value={details.address} onChange={(e) => setDetails((d) => ({ ...d, address: e.target.value }))} />}
                </Field>
              )}
              <Field label={uiText("yourName", lang)} optional={uiText("optional", lang)}>
                {(id) => <input id={id} autoComplete="name" maxLength={80} value={details.name} onChange={(e) => setDetails((d) => ({ ...d, name: e.target.value }))} />}
              </Field>
              <Field label={uiText("orderNote", lang)} optional={uiText("optional", lang)}>
                {(id) => <input id={id} maxLength={200} value={details.note} onChange={(e) => setDetails((d) => ({ ...d, note: e.target.value }))} />}
              </Field>
            </div>

            <div className="grid gap-2">
              {links.telegram && (
                <a href={links.telegram} target="_blank" rel="noopener" className="btn btn-primary" onClick={() => record("telegram")}>
                  <UiIcon name="send" className="size-5" />
                  {uiText("sendTelegram", lang)}
                </a>
              )}
              {links.whatsapp && (
                <a href={links.whatsapp} target="_blank" rel="noopener" className={`btn ${links.telegram ? "btn-outline" : "btn-primary"}`} onClick={() => record("whatsapp")}>
                  <Icon name="message" className="size-5" />
                  {uiText("sendWhatsapp", lang)}
                </a>
              )}
              {!links.telegram && !links.whatsapp && <p className="text-center text-muted">{uiText("exampleOrder", lang)}</p>}
              <p role="status" className="text-center text-sm text-muted">
                {sent ? uiText("orderOpened", lang) : uiText("sendHint", lang)}
              </p>
              {sent && (
                <div className="flex flex-wrap justify-center gap-x-5 gap-y-1">
                  <button type="button" className="arrow-link" onClick={copy}>
                    {copied ? uiText("copied", lang) : uiText("copyOrder", lang)}
                  </button>
                  <button
                    type="button"
                    className="arrow-link"
                    onClick={() => {
                      order.clear();
                      onClose();
                    }}
                  >
                    {uiText("clearOrder", lang)}
                  </button>
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </dialog>
  );
}

function Field({ label, optional, children }: { label: string; optional?: string; children: (id: string) => ReactNode }) {
  const id = useId();
  return (
    <div className="order-field">
      <label htmlFor={id}>
        {label}
        {optional && <span className="text-muted"> ({optional})</span>}
      </label>
      {children(id)}
    </div>
  );
}
