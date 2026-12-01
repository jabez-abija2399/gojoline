import type { Page, Site } from "./types";

/*
 * Locked: the booking page of a site with a `booking` section ("/my-booking", "/am/my-booking").
 * The booking's number and secret travel in the link's #fragment, which browsers never send to the
 * host (so they stay out of its logs): "#n=B-0003&t=<secret>". Shared with Gojoline's server.
 */
export const BOOKING_PATH = "/my-booking";

/** "B-0001" … "B-999999": booking numbers people can say on the phone (orders are "A-0001"). */
export const BOOKING_NUMBER = /^B-\d{4,6}$/;
export const BOOKING_TOKEN = /^[\w-]{43}$/;

export function bookingFragment(number: string, token: string): string {
  return `#n=${encodeURIComponent(number)}&t=${encodeURIComponent(token)}`;
}

/** The site takes bookings: one of its pages has a booking section. */
export function bookingOn(site: Site): boolean {
  return site.pages.some((p) => p.sections.some((s) => s.type === "booking"));
}

/** The booking page every booking site gets (prerendered shell; the booking loads in the browser). */
export function bookingPage(site: Site): (Page & { myBooking: true }) | null {
  if (!bookingOn(site) || site.pages.some((p) => p.path === BOOKING_PATH)) return null;
  return { path: BOOKING_PATH, title: { en: "Your booking", am: "ቀጠሮዎ" }, sections: [], myBooking: true };
}
