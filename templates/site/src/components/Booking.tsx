import { useEffect, useState, type ComponentType } from "react";
import { BOOKING_PATH } from "../lib/booking";
import { startBookingFetch } from "../lib/booking-early";
import { paintedHeading } from "../lib/painted";
import { useSite } from "../lib/context";

/*
 * The booking page ("/my-booking") of a site with a booking section: a prerendered shell (heading,
 * a box that keeps its room) and, once the page is in the browser, the booking from the Data API in
 * its own small chunk. Sites without a booking section get an empty stand-in for this file
 * (scripts/only-used-styles.ts).
 */

const loadMyBooking = () => Promise.all([import("./MyBooking"), import("../lib/booking-api")]).then(([m]) => m.default);

// On the booking page, its status request starts as this file loads, before the page hydrates.
if (typeof location !== "undefined" && location.pathname.replace(/\/+$/, "").endsWith(BOOKING_PATH)) startBookingFetch(location.hash);

/**
 * The booking page: as the order page (components/Order.tsx), the early script writes the status
 * into the shell when it has it, and the shell keeps that until the page's chunk draws it.
 */
export function MyBookingPage() {
  const { page, text } = useSite();
  const [Track, setTrack] = useState<ComponentType<{ onHeading: (text: string | null) => void }> | null>(null);
  // One heading for the page's whole life (screen readers keep their place), as on the order page.
  // What the early script already wrote stays (lib/painted.ts).
  const [heading, setHeading] = useState<string | null>(() => paintedHeading("booking-track"));
  useEffect(() => {
    startBookingFetch(location.hash);
    void loadMyBooking().then((c) => setTrack(() => c), () => undefined);
  }, []);
  return (
    <section className="booking-track">
      <h1 className="font-heading text-3xl font-bold tabular-nums" suppressHydrationWarning>
        {heading ?? text(page.title)}
      </h1>
      {Track ? <Track onHeading={setHeading} /> : <div aria-hidden="true" className="booking-track-skeleton" data-early="" suppressHydrationWarning dangerouslySetInnerHTML={{ __html: "" }} />}
    </section>
  );
}
