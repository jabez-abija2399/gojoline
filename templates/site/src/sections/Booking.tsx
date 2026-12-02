import { lazy, Suspense, useRef, useState } from "react";
import { SectionHead } from "../components/SectionHead";
import { formatDuration } from "../lib/booking-time";
import { serviceKey } from "../lib/booking-keys";
import { startSlotsFetch } from "../lib/booking-early";
import { useSite } from "../lib/context";
import { formatPrice } from "../lib/i18n";
import type { BookingSection, Lang } from "../lib/types";

/*
 * Bookings: the services as the site shows them (baked into the page), each with a Book button.
 * Open times come from Gojoline's booking API only once a visitor opens the sheet, which loads in
 * its own chunk with the booking API code. Sites without a booking section get an empty stand-in
 * for this file (scripts/only-used-styles.ts).
 */

const WORDS = {
  en: { book: "Book", bookService: "Book {service}", choose: "Choose a time", loading: "Loading…" },
  am: { book: "ይያዙ", bookService: "{service} ይያዙ", choose: "ሰዓት ይምረጡ", loading: "በመጫን ላይ…" },
} satisfies Record<Lang, Record<string, string>>;

// The sheet and the API code it uses are fetched together, not one after the other.
const loadSheet = () => Promise.all([import("../components/BookingSheet"), import("../lib/booking-api")]).then(([m]) => m);
const BookingSheet = lazy(loadSheet);

export function Booking({ section }: { section: BookingSection }) {
  const { text, lang } = useSite();
  const w = WORDS[lang];
  // null: never opened (nothing loaded); a string: the service chosen ("" lets the sheet pick).
  const [chosen, setChosen] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const opener = useRef<HTMLElement | null>(null);
  // The tapped button says it is loading until the sheet's code has arrived (slow connections).
  const [pending, setPending] = useState<number | null>(null);
  const services = section.services ?? [];
  const start = (key: string, el: HTMLElement, which: number) => {
    opener.current = el;
    setPending(which);
    // Open times are asked for now, while the sheet's code downloads.
    startSlotsFetch(key);
    void loadSheet().then(() => setPending(null), () => setPending(null));
    setChosen(key);
    setOpen(true);
  };
  const busy = (which: number) => (pending === which ? { "aria-busy": true as const } : {});
  return (
    <section id={section.id ?? "book"} className="section">
      <div className="container-site flex flex-col gap-8 md:gap-10">
        <SectionHead eyebrow={section.eyebrow} heading={section.heading} intro={section.intro} />
        {services.length > 0 && (
          <ul role="list" className="booking-services">
            {services.map((s, i) => {
              const name = text(s.name);
              return (
                <li key={i} className="booking-service">
                  <div className="min-w-0 flex-1">
                    <p className="font-heading text-lg font-semibold [overflow-wrap:break-word]">{name}</p>
                    {s.description && <p className="text-muted">{text(s.description)}</p>}
                    <p className="text-sm text-muted">
                      {formatDuration(s.duration, lang)}
                      {s.price && <span className="font-semibold text-[var(--site-text)]"> · {formatPrice(s.price, lang)}</span>}
                    </p>
                  </div>
                  <button type="button" className="btn btn-outline booking-book" onClick={(e) => start(serviceKey(s), e.currentTarget, i)} onPointerEnter={() => void loadSheet()} aria-label={pending === i ? w.loading : w.bookService.replace("{service}", () => name)} aria-haspopup="dialog" {...busy(i)}>
                    {pending === i ? w.loading : w.book}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        <div>
          <button type="button" className="btn btn-primary" onClick={(e) => start(services[0] ? serviceKey(services[0]) : "", e.currentTarget, -1)} onPointerEnter={() => void loadSheet()} aria-haspopup="dialog" {...busy(-1)}>
            {pending === -1 ? w.loading : w.choose}
          </button>
        </div>
      </div>
      {chosen !== null && (
        <Suspense fallback={null}>
          <BookingSheet
            open={open}
            service={chosen}
            section={section}
            onClose={() => {
              setOpen(false);
              // Focus goes back to the button that opened the sheet.
              requestAnimationFrame(() => opener.current?.focus());
            }}
          />
        </Suspense>
      )}
    </section>
  );
}
