import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useSite } from "../lib/context";
import { formatPrice, uiText } from "../lib/i18n";
import { publishMeta } from "../lib/meta";
import { formatTotals, type OrderDetails, type OrderMethod } from "../lib/order";
import { orderLinks, orderMessage } from "../lib/order-message";
import { orderText } from "../lib/order-text";
import type { Lang } from "../lib/types";
import { Icon } from "./Icon";
import { ORDER_FORM_ID, Stepper, useOrderLines, type OrderStore } from "./Order";
import { UiIcon } from "./UiIcon";

/* The basket sheet: loaded only when a visitor first opens (or starts filling) the basket. */

const words = {
  en: {
    howToGet: "How do you want it?",
    yourOrder: "Your order",
    total: "Total",
    pickup: "Pick up",
    delivery: "Delivery",
    yourName: "Your name",
    deliverTo: "Deliver to",
    deliverHint: "Area, street, a landmark",
    orderNote: "Anything else?",
    optional: "optional",
    sendTelegram: "Send order on Telegram",
    sendWhatsapp: "Send order on WhatsApp",
    sendHint: "Opens the chat with your order written. Just press send.",
    orderOpened: "Your order is written in the chat. Press send there to place it.",
    copyOrder: "Copy order",
    copied: "Copied",
    clearOrder: "Clear order",
    orderEmpty: "Your order is empty. Add something from the list.",
    exampleOrder: "This is an example site. On your site, the order opens your Telegram or WhatsApp with everything written.",
  },
  am: {
    howToGet: "እንዴት ይድረስዎ?",
    yourOrder: "የእርስዎ ትዕዛዝ",
    total: "ጠቅላላ",
    pickup: "መጥቼ እወስዳለሁ",
    delivery: "ይድረስልኝ",
    yourName: "ስምዎ",
    deliverTo: "የሚደርስበት ቦታ",
    deliverHint: "ሰፈር፣ መንገድ፣ የሚታወቅ ቦታ",
    orderNote: "ሌላ የሚሉት አለ?",
    optional: "ካልፈለጉ ይተዉት",
    sendTelegram: "ትዕዛዙን በቴሌግራም ይላኩ",
    sendWhatsapp: "ትዕዛዙን በዋትስአፕ ይላኩ",
    sendHint: "ትዕዛዝዎ ተጽፎ ቴሌግራም ወይም ዋትስአፕ ይከፈታል። መላክን ብቻ ይጫኑ።",
    orderOpened: "ትዕዛዝዎ በቴሌግራም ወይም በዋትስአፕ ተጽፏል። ለማዘዝ እዚያ መላክን ይጫኑ።",
    copyOrder: "ትዕዛዙን ይቅዱ",
    copied: "ተቀድቷል",
    clearOrder: "ትዕዛዙን ያጽዱ",
    orderEmpty: "ትዕዛዝዎ ባዶ ነው። ከዝርዝሩ ይምረጡ።",
    exampleOrder: "ይህ የምሳሌ ድረ-ገጽ ነው። በእርስዎ ድረ-ገጽ ላይ ትዕዛዙ ሁሉ ተጽፎ ቴሌግራምዎን ወይም ዋትስአፕዎን ይከፍታል።",
  },
} as const;
const say = (key: keyof (typeof words)["en"], lang: Lang) => words[lang][key];

/** Change amounts, choose pickup or delivery, then send it in Telegram or WhatsApp. */
export default function OrderSheet({ store, open, onClose }: { store: OrderStore; open: boolean; onClose: () => void }) {
  const lines = useOrderLines(store);
  const { site, text, lang } = useSite();
  const ref = useRef<HTMLDialogElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const titleId = useId();
  const [details, setDetails] = useState<OrderDetails>({ method: "pickup", name: "", address: "", note: "" });
  const [sent, setSent] = useState(false);
  const [copied, setCopied] = useState(false);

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
  const set = (key: string, name: string, qty: number, row: number) => {
    // The row whose last one goes: focus moves to the row that takes its place, else the heading.
    if (qty <= 0)
      requestAnimationFrame(() => {
        const rows = listRef.current?.querySelectorAll<HTMLElement>(".order-stepper button:first-child");
        (rows?.[Math.min(row, (rows?.length ?? 1) - 1)] ?? headingRef.current)?.focus();
      });
    store.dispatch({ type: "set", key, qty }, qty <= 0 ? orderText("removedItem", lang).replace("{item}", name) : `${name}: ${Math.min(qty, 99)}`);
  };

  // The message and links are worked out only while the sheet is open.
  const message = open ? orderMessage(lines, { ...details, method }, text(site.name), lang) : "";
  const links = open ? orderLinks(site.business, message) : {};

  function record(channel: "telegram" | "whatsapp") {
    setSent(true);
    if (!publishMeta.dataApiUrl || !publishMeta.siteId || !publishMeta.siteKey) return;
    const answers = {
      items: lines.map((l) => `${l.qty} × ${l.name}`).join("\n").slice(0, 2000),
      total: formatTotals(lines, lang).slice(0, 300),
      method: `${method}, ${channel}`,
      name: details.name.trim().slice(0, 300),
      address: method === "delivery" ? details.address.trim().slice(0, 2000) : "",
      note: details.note.trim().slice(0, 2000),
    };
    // Also in the owner's dashboard, in case the chat message is never sent. Best effort.
    void fetch(`${publishMeta.dataApiUrl}/api/public/sites/${publishMeta.siteId}/forms/${ORDER_FORM_ID}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Site-Key": publishMeta.siteKey },
      // Each line's item key, in the same order as the lines: the Data API flags any sold out.
      body: JSON.stringify({ answers, keys: lines.map((l) => l.item ?? ""), lang, _hp: "", _ms: 60_000 }),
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
      {open && (
        <div className="order-sheet-body">
          <div className="flex items-center justify-between gap-3">
            <h2 ref={headingRef} id={titleId} tabIndex={-1} className="font-heading text-2xl font-bold focus:outline-none">
              {say("yourOrder", lang)}
            </h2>
            <button type="button" className="order-icon-button" onClick={onClose} aria-label={uiText("close", lang)}>
              <UiIcon name="x" className="size-5" />
            </button>
          </div>

          {lines.length === 0 ? (
            <p className="text-muted">{say("orderEmpty", lang)}</p>
          ) : (
            <>
              <ul ref={listRef} className="order-lines">
                {lines.map((l, i) => (
                  <li key={l.key}>
                    <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{l.name}</span>
                    <Stepper name={l.name} qty={l.qty} lang={lang} onLess={() => set(l.key, l.name, l.qty - 1, i)} onMore={() => set(l.key, l.name, l.qty + 1, i)} />
                    <span className="w-24 shrink-0 text-end font-semibold tabular-nums">{formatPrice({ ...l.price, amountMinor: l.price.amountMinor * l.qty }, lang)}</span>
                  </li>
                ))}
              </ul>
              <p className="order-total">
                <span>{say("total", lang)}</span>
                <span className="tabular-nums">{formatTotals(lines, lang)}</span>
              </p>

              {delivery && (
                <fieldset className="order-choice">
                  <legend className="sr-only">{say("howToGet", lang)}</legend>
                  {(["pickup", "delivery"] as const).map((m) => (
                    <label key={m}>
                      <input type="radio" name="order-method" checked={details.method === m} onChange={() => setDetails((d) => ({ ...d, method: m }))} />
                      <span>{say(m, lang)}</span>
                    </label>
                  ))}
                </fieldset>
              )}

              <div className="grid gap-3">
                {method === "delivery" && (
                  <Field label={say("deliverTo", lang)}>
                    {(id) => <textarea id={id} rows={2} maxLength={300} placeholder={say("deliverHint", lang)} value={details.address} onChange={(e) => setDetails((d) => ({ ...d, address: e.target.value }))} />}
                  </Field>
                )}
                <Field label={say("yourName", lang)} optional={say("optional", lang)}>
                  {(id) => <input id={id} autoComplete="name" maxLength={80} value={details.name} onChange={(e) => setDetails((d) => ({ ...d, name: e.target.value }))} />}
                </Field>
                <Field label={say("orderNote", lang)} optional={say("optional", lang)}>
                  {(id) => <input id={id} maxLength={200} value={details.note} onChange={(e) => setDetails((d) => ({ ...d, note: e.target.value }))} />}
                </Field>
              </div>

              <div className="grid gap-2">
                {links.telegram && (
                  <a href={links.telegram} target="_blank" rel="noopener" className="btn btn-primary" onClick={() => record("telegram")}>
                    <UiIcon name="send" className="size-5" />
                    {say("sendTelegram", lang)}
                  </a>
                )}
                {links.whatsapp && (
                  <a href={links.whatsapp} target="_blank" rel="noopener" className={`btn ${links.telegram ? "btn-outline" : "btn-primary"}`} onClick={() => record("whatsapp")}>
                    <Icon name="message" className="size-5" />
                    {say("sendWhatsapp", lang)}
                  </a>
                )}
                {!links.telegram && !links.whatsapp && <p className="text-center text-muted">{say("exampleOrder", lang)}</p>}
                <p role="status" className="text-center text-sm text-muted">
                  {sent ? say("orderOpened", lang) : say("sendHint", lang)}
                </p>
                {sent && (
                  <div className="flex flex-wrap justify-center gap-x-5 gap-y-1">
                    <button type="button" className="arrow-link" onClick={copy}>
                      {copied ? say("copied", lang) : say("copyOrder", lang)}
                    </button>
                    <button
                      type="button"
                      className="arrow-link"
                      onClick={() => {
                        store.dispatch({ type: "clear" }, orderText("orderEmptyShort", lang));
                        onClose();
                      }}
                    >
                      {say("clearOrder", lang)}
                    </button>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      )}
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
