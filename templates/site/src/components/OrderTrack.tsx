import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from "react";
import { useSite } from "../lib/context";
import { formatPrice, localePath } from "../lib/i18n";
import { claimOrder, fetchOrder, orderFromLocation, TX_REF, type TrackedOrder } from "../lib/order-api";
import type { Lang, Text } from "../lib/types";

/* The order tracking page's live part: loaded in its own chunk on that page only. */

const words = {
  en: {
    order: "Order {number}",
    steps: ["Order placed", "Payment sent", "Payment confirmed", "Ready", "Delivered"],
    progress: "Progress",
    pay: "Pay {total} by Telebirr or bank transfer, then send the transaction ID from your SMS below.",
    wait: "The shop will contact you to confirm your order.",
    wait_confirm: "Thank you! The shop is checking your payment ({ref}). This page shows it when they confirm.",
    preparing: "Payment confirmed. Your order is being prepared.",
    readyPickup: "Your order is ready. You can pick it up now.",
    readyDelivery: "Your order is ready and on its way soon.",
    done: "Delivered. Thank you for your order!",
    cancelled: "This order was cancelled. Contact the shop if you have a question.",
    payTo: "Pay to",
    copy: "Copy",
    copied: "Copied",
    claimTitle: "Send the transaction ID",
    claimAgain: "Wrong ID? Send it again",
    paidBy: "Paid by",
    methods: { telebirr: "Telebirr", cbe: "CBE", other: "Other bank" },
    ref: "Transaction ID",
    refHint: "As it is in your SMS, like FT24123ABC12",
    refBad: "Please write the transaction ID as it is in your SMS (letters and numbers).",
    send: "Send",
    sending: "Sending…",
    claimed: "Sent. The shop will check it and confirm.",
    claimLate: "The shop has already moved your order on. Refresh to see it.",
    items: "Your items",
    total: "Total",
    refresh: "Refresh",
    checked: "Updated {time}",
    loading: "Loading your order…",
    none: "Open the link you got when you ordered to see your order here.",
    notFound: "We couldn't find this order. Check that you opened the whole link from your order.",
    down: "Couldn't load your order. Check your connection and try again.",
    failed: "Couldn't send that. Check your connection and try again.",
    home: "Back to the home page",
    kinds: { telebirr: "Telebirr", cbe: "Commercial Bank of Ethiopia", awash: "Awash Bank", dashen: "Dashen Bank", abyssinia: "Bank of Abyssinia", other: "Bank" },
  },
  am: {
    order: "ትዕዛዝ {number}",
    steps: ["ትዕዛዝ ገብቷል", "ክፍያ ተልኳል", "ክፍያ ተረጋግጧል", "ዝግጁ", "ደርሷል"],
    progress: "ሂደት",
    pay: "{total} በቴሌብር ወይም በባንክ ዝውውር ይክፈሉ፤ ከዚያ ከኤስኤምኤስዎ ያለውን የግብይት መለያ ከታች ይላኩ።",
    wait: "ሱቁ ትዕዛዝዎን ለማረጋገጥ ያገኝዎታል።",
    wait_confirm: "እናመሰግናለን! ሱቁ ክፍያዎን ({ref}) እያጣራ ነው። ሲያረጋግጡ ይህ ገጽ ያሳያል።",
    preparing: "ክፍያው ተረጋግጧል። ትዕዛዝዎ እየተዘጋጀ ነው።",
    readyPickup: "ትዕዛዝዎ ዝግጁ ነው። አሁን መጥተው መውሰድ ይችላሉ።",
    readyDelivery: "ትዕዛዝዎ ዝግጁ ነው፤ በቅርቡ ይደርስዎታል።",
    done: "ደርሷል። ስላዘዙ እናመሰግናለን!",
    cancelled: "ይህ ትዕዛዝ ተሰርዟል። ጥያቄ ካለዎት ሱቁን ያግኙ።",
    payTo: "የሚከፈልበት",
    copy: "ቅዳ",
    copied: "ተቀድቷል",
    claimTitle: "የግብይት መለያውን ይላኩ",
    claimAgain: "መለያው ተሳስቷል? እንደገና ይላኩ",
    paidBy: "የከፈሉበት",
    methods: { telebirr: "ቴሌብር", cbe: "ንግድ ባንክ", other: "ሌላ ባንክ" },
    ref: "የግብይት መለያ",
    refHint: "በኤስኤምኤስዎ እንዳለው፤ ለምሳሌ FT24123ABC12",
    refBad: "እባክዎ የግብይት መለያውን በኤስኤምኤስዎ እንዳለው ይጻፉ (ፊደላትና ቁጥሮች)።",
    send: "ላክ",
    sending: "በመላክ ላይ…",
    claimed: "ተልኳል። ሱቁ አጣርቶ ያረጋግጣል።",
    claimLate: "ሱቁ ትዕዛዝዎን አስቀድሞ አሳልፏል። ለማየት ያድሱት።",
    items: "ዕቃዎችዎ",
    total: "ጠቅላላ",
    refresh: "አድስ",
    checked: "{time} ላይ ታድሷል",
    loading: "ትዕዛዝዎ እየተጫነ ነው…",
    none: "ትዕዛዝዎን እዚህ ለማየት ሲያዝዙ ያገኙትን ሊንክ ይክፈቱ።",
    notFound: "ይህን ትዕዛዝ ማግኘት አልተቻለም። ከትዕዛዝዎ ያገኙትን ሙሉ ሊንክ መክፈትዎን ያረጋግጡ።",
    down: "ትዕዛዝዎን መጫን አልተቻለም። ግንኙነትዎን አረጋግጠው እንደገና ይሞክሩ።",
    failed: "መላክ አልተቻለም። ግንኙነትዎን አረጋግጠው እንደገና ይሞክሩ።",
    home: "ወደ መነሻ ገጽ ይመለሱ",
    kinds: { telebirr: "ቴሌብር", cbe: "የኢትዮጵያ ንግድ ባንክ", awash: "አዋሽ ባንክ", dashen: "ዳሽን ባንክ", abyssinia: "አቢሲኒያ ባንክ", other: "ባንክ" },
  },
} as const;

/** How far along each status is, on the five steps (cancelled shows its own note). */
const STEP: Record<TrackedOrder["status"], number> = { placed: 0, payment_claimed: 1, confirmed: 2, paid: 2, ready: 3, delivered: 4, cancelled: -1 };

export default function OrderTrack() {
  const { site, lang, page, text } = useSite();
  const w = words[lang];
  const [which] = useState(() => orderFromLocation(window.location));
  const [state, setState] = useState<{ order?: TrackedOrder; error?: "not_found" | "down"; at?: Date; loading: boolean }>({ loading: Boolean(which) });
  const headingRef = useRef<HTMLHeadingElement>(null);

  const load = useCallback(async () => {
    if (!which) return;
    setState((s) => ({ ...s, loading: true }));
    const r = await fetchOrder(which.number, which.token);
    setState((s) => (r.ok ? { order: r.order, at: new Date(), loading: false } : { order: s.order, error: r.kind === "not_found" ? "not_found" : "down", at: s.at, loading: false }));
  }, [which]);

  useEffect(() => {
    void load();
  }, [load]);

  const time = (d: Date) => new Intl.DateTimeFormat(lang === "am" ? "am-ET" : "en-GB", { timeStyle: "short" }).format(d);
  const o = state.order;

  if (!which)
    return (
      <>
        <h1 className="font-heading text-3xl font-bold">{text(page.title)}</h1>
        <p>{w.none}</p>
        <a className="arrow-link" href={localePath("/", lang, site)}>{w.home}</a>
      </>
    );

  return (
    <>
      <h1 ref={headingRef} className="font-heading text-3xl font-bold tabular-nums">
        {w.order.replace("{number}", which.number)}
      </h1>
      {!o && state.loading && (
        <div role="status" className="order-track-skeleton">
          <span className="sr-only">{w.loading}</span>
        </div>
      )}
      {state.error && (
        <div role="alert" className="order-next">
          <p>{state.error === "not_found" ? w.notFound : w.down}</p>
        </div>
      )}
      {o && <Status order={o} lang={lang} token={which.token} onChange={(order) => setState({ order, at: new Date(), loading: false })} />}
      {(o || state.error === "down") && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <button type="button" className="btn btn-outline" onClick={() => void load()} aria-disabled={state.loading || undefined}>
            {w.refresh}
          </button>
          <p role="status" className="text-sm text-muted">
            {state.loading ? w.loading : state.at ? w.checked.replace("{time}", time(state.at)) : ""}
          </p>
        </div>
      )}
    </>
  );
}

export function Status({ order: o, lang, token, onChange }: { order: TrackedOrder; lang: Lang; token: string; onChange: (o: TrackedOrder) => void }) {
  const w = words[lang];
  const total = formatPrice({ amountMinor: o.totalMinor, currency: o.currency as "ETB" }, lang);
  const step = STEP[o.status];
  const next =
    o.next === "pay" ? w.pay.replace("{total}", total)
    : o.next === "wait_confirm" ? w.wait_confirm.replace("{ref}", o.txRef ?? "")
    : o.next === "ready" ? (o.method === "delivery" ? w.readyDelivery : w.readyPickup)
    : w[o.next];
  const say = (t: Text | undefined) => t?.[lang] || t?.en || t?.am || "";
  return (
    <>
      {o.status === "cancelled" ? null : (
        <ol className="order-steps" aria-label={w.progress}>
          {w.steps.map((label, i) => (
            <li key={i} {...(i < step || (i === step && i === 4) ? { "data-done": "" } : {})} aria-current={i === step ? "step" : undefined}>
              {label}
            </li>
          ))}
        </ol>
      )}
      <div className="order-next">
        <p className="font-semibold">{next}</p>
        {o.pay.length > 0 && (o.next === "pay" || o.next === "wait_confirm") && (
          <>
            {o.next === "pay" && (
              <ul className="order-accounts" aria-label={w.payTo}>
                {o.pay.map((a, i) => (
                  <Account key={i} label={say(a.name) || w.kinds[a.kind as keyof typeof w.kinds] || w.kinds.other} account={a.account} holder={say(a.holder)} lang={lang} />
                ))}
              </ul>
            )}
            <Claim lang={lang} number={o.number} token={token} again={o.next === "wait_confirm"} onChange={onChange} />
          </>
        )}
      </div>
      <section aria-labelledby="order-items" className="grid gap-2">
        <h2 id="order-items" className="font-heading text-xl font-bold">{w.items}</h2>
        <ul className="order-lines">
          {o.lines.map((l, i) => (
            <li key={i}>
              <span className="tabular-nums text-muted">{l.qty} ×</span>
              <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{say(l.name)}</span>
              <span className="shrink-0 font-semibold tabular-nums">{formatPrice({ amountMinor: l.unitMinor * l.qty, currency: o.currency as "ETB" }, lang)}</span>
            </li>
          ))}
        </ul>
        <p className="order-total">
          <span>{w.total}</span>
          <span className="tabular-nums">{total}</span>
        </p>
      </section>
    </>
  );
}

function Account({ label, account, holder, lang }: { label: string; account: string; holder: string; lang: Lang }) {
  const w = words[lang];
  const [copied, setCopied] = useState(false);
  return (
    <li>
      <span className="min-w-0 flex-1">
        <span className="block text-sm text-muted">{label}</span>
        <span className="block font-semibold tabular-nums [overflow-wrap:anywhere]">{account}</span>
        <span className="block text-sm">{holder}</span>
      </span>
      <button
        type="button"
        className="btn btn-outline"
        aria-label={`${w.copy} ${account}`}
        onClick={() =>
          void navigator.clipboard?.writeText(account.replace(/\s+/g, "")).then(
            () => {
              setCopied(true);
              setTimeout(() => setCopied(false), 2000);
            },
            () => undefined,
          )
        }
      >
        {copied ? w.copied : w.copy}
      </button>
    </li>
  );
}

function Claim({ lang, number, token, again, onChange }: { lang: Lang; number: string; token: string; again: boolean; onChange: (o: TrackedOrder) => void }) {
  const w = words[lang];
  const id = useId();
  const [method, setMethod] = useState<"telebirr" | "cbe" | "other">("telebirr");
  const [ref, setRef] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    const clean = ref.replace(/\s+/g, "");
    if (!TX_REF.test(clean)) {
      setError(w.refBad);
      return document.getElementById(`${id}-ref`)?.focus();
    }
    setError("");
    setBusy(true);
    const r = await claimOrder(number, token, clean, method);
    setBusy(false);
    if (r.ok) {
      setRef("");
      setNote(w.claimed);
      return onChange(r.order);
    }
    if (r.kind === "invalid") return setError(w.refBad);
    setNote(r.kind === "late" ? w.claimLate : w.failed);
  }

  const form = (
    <form className="grid gap-3" noValidate onSubmit={(e) => void submit(e)}>
      <fieldset className="order-choice" style={{ gridTemplateColumns: "1fr 1fr 1fr" }}>
        <legend className="sr-only">{w.paidBy}</legend>
        {(["telebirr", "cbe", "other"] as const).map((m) => (
          <label key={m}>
            <input type="radio" name={`${id}-method`} checked={method === m} onChange={() => setMethod(m)} />
            <span>{w.methods[m]}</span>
          </label>
        ))}
      </fieldset>
      <div className="order-field">
        <label htmlFor={`${id}-ref`}>{w.ref}</label>
        <input id={`${id}-ref`} value={ref} onChange={(e) => setRef(e.target.value)} autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={40} placeholder={w.refHint} aria-describedby={error ? `${id}-err` : undefined} aria-invalid={error ? true : undefined} />
        {error && (
          <span id={`${id}-err`} className="order-error">
            {error}
          </span>
        )}
      </div>
      <button type="submit" className="btn btn-primary" aria-disabled={busy || undefined}>
        {busy ? w.sending : w.send}
      </button>
      <p role="status" className="text-sm">
        {note}
      </p>
    </form>
  );

  return again ? (
    <details>
      <summary className="arrow-link cursor-pointer">{w.claimAgain}</summary>
      <div className="pt-3">{form}</div>
    </details>
  ) : (
    <div className="grid gap-2">
      <h2 className="font-heading text-xl font-bold">{w.claimTitle}</h2>
      {form}
    </div>
  );
}
