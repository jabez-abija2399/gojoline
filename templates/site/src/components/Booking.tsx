import { lazy, Suspense, useEffect, useState } from "react";
import { BOOKING_PATH } from "../lib/booking";
import { startBookingFetch } from "../lib/booking-early";
import { useSite } from "../lib/context";

/*
 * The booking page ("/my-booking") of a site with a booking section: a prerendered shell (heading,
 * a box that keeps its room) and, once the page is in the browser, the booking from the Data API in
 * its own small chunk. Sites without a booking section get an empty stand-in for this file
 * (scripts/only-used-styles.ts).
 */

const MyBooking = lazy(() => Promise.all([import("./MyBooking"), import("../lib/booking-api")]).then(([m]) => m));

// On the booking page, its status request starts as this file loads, before the page hydrates.
if (typeof location !== "undefined" && location.pathname.replace(/\/+$/, "").endsWith(BOOKING_PATH)) startBookingFetch(location.hash);

export function MyBookingPage() {
  const { page, text } = useSite();
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    startBookingFetch(location.hash);
    setMounted(true);
  }, []);
  const shell = (
    <>
      <h1 className="font-heading text-3xl font-bold">{text(page.title)}</h1>
      <div aria-hidden="true" className="booking-track-skeleton" />
    </>
  );
  return <section className="booking-track">{mounted ? <Suspense fallback={shell}><MyBooking /></Suspense> : shell}</section>;
}
