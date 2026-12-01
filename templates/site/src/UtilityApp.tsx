import { MyBookingPage } from "./components/Booking";
import { OrderTrackPage } from "./components/Order";
import type { BuiltPage } from "./lib/details";
import type { Lang, Site } from "./lib/types";
import { Shell } from "./Shell";

/** The order page and the booking page: the site's frame and the page's own live part, no sections. */
export function UtilityApp({ site, page, lang }: { site: Site; page: BuiltPage; lang: Lang }) {
  return (
    <Shell site={site} page={page} lang={lang}>
      {page.track && <OrderTrackPage />}
      {page.myBooking && <MyBookingPage />}
    </Shell>
  );
}
