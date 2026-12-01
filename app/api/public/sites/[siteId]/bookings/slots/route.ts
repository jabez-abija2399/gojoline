import { z } from "zod";
import { publicBookingDeps } from "@/lib/bookings/deps";
import { openTimes } from "@/lib/bookings/public";
import { cors } from "@/lib/cloud/cors";
import { ipAllowed } from "@/lib/cloud/ip-limit";
import { clientIp } from "@/lib/server/request";
import { services } from "@/lib/server/services";

/**
 * Public Data API: open times for one service over up to 14 days, worked out on the server from
 * the owner's hours, step, capacity, lead time, horizon, days off and the places already booked.
 * A plain GET with the site key in `?key=` (no preflight on slow phones); the site's setup and
 * booked places are read through a few seconds' cache on this server. Never cached by browsers:
 * times go as others book.
 */
type Ctx = RouteContext<"/api/public/sites/[siteId]/bookings/slots">;
const ids = z.object({ siteId: z.uuid() });
const noStore = { "Cache-Control": "no-store" };

export async function GET(request: Request, ctx: Ctx) {
  const params = ids.safeParse(await ctx.params);
  const deps = publicBookingDeps();
  if (!params.success || !deps) return Response.json({ error: "not_found" }, { status: 404, headers: noStore });
  const ip = await clientIp();
  if (!(await ipAllowed(deps.limiter, "booking-slots", ip, 120))) return Response.json({ error: "too_many" }, { status: 429, headers: noStore });
  const svc = services();
  const query = Object.fromEntries(new URL(request.url).searchParams);
  // The site's status, key and addresses from the minute-long public cache.
  const result = await openTimes(
    { ...deps, site: async (id) => (await svc.publicSites.get(id))?.site ?? null },
    { projectId: params.data.siteId, origin: request.headers.get("origin"), siteKey: query.key ?? request.headers.get("x-site-key"), ip, query },
  );
  // Open times may be shared by caches in front of the app for a few seconds (one answer per site,
  // service and days; nothing personal), so a busy site doesn't read them per visitor.
  const cache = result.status === 200 ? { "Cache-Control": "public, s-maxage=5, stale-while-revalidate=25" } : noStore;
  return Response.json(result.body, { status: result.status, headers: { ...cors(result.allowOrigin, "GET"), ...cache } });
}
