import { z } from "zod";
import { publicBookingDeps } from "@/lib/bookings/deps";
import { trackBooking } from "@/lib/bookings/public";
import { allowedOrigin, cors } from "@/lib/cloud/cors";
import { ipAllowed } from "@/lib/cloud/ip-limit";
import { clientIp } from "@/lib/server/request";
import { services } from "@/lib/server/services";

/**
 * Public Data API: the site's booking page reads a booking with its secret in `X-Booking-Token`
 * (never in the address) and the site key in `X-Site-Key`. Never the customer's name, phone or note.
 */
type Ctx = RouteContext<"/api/public/sites/[siteId]/bookings/[number]">;
const ids = z.object({ siteId: z.uuid(), number: z.string().max(12) });
// A secret in the query is refused: it would be logged on the way.
const query = z.object({ key: z.string().max(64).optional() }).strict();
const noStore = { "Cache-Control": "no-store" };

export async function OPTIONS(request: Request, ctx: Ctx) {
  const params = ids.safeParse(await ctx.params);
  if (!(await ipAllowed(services().rateLimiter, "bookings", await clientIp(), 60))) return new Response(null, { status: 429 });
  const site = params.success ? (await services().publicSites.get(params.data.siteId))?.site : null;
  const allowed = allowedOrigin(site ?? null, request.headers.get("origin"));
  return new Response(null, { status: allowed ? 204 : 403, headers: cors(allowed, "GET") });
}

export async function GET(request: Request, ctx: Ctx) {
  const params = ids.safeParse(await ctx.params);
  const deps = publicBookingDeps();
  if (!params.success || !deps) return Response.json({ error: "not_found" }, { status: 404, headers: noStore });
  const ip = await clientIp();
  if (!(await ipAllowed(deps.limiter, "booking-track", ip, 120))) return Response.json({ error: "too_many" }, { status: 429, headers: noStore });
  const q = query.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!q.success) return Response.json({ error: "invalid" }, { status: 400, headers: noStore });
  const svc = services();
  const result = await trackBooking(
    { ...deps, site: async (id) => (await svc.publicSites.get(id))?.site ?? null },
    { projectId: params.data.siteId, origin: request.headers.get("origin"), siteKey: q.data.key ?? request.headers.get("x-site-key"), ip, number: params.data.number, token: request.headers.get("x-booking-token") },
  );
  return Response.json(result.body, { status: result.status, headers: { ...cors(result.allowOrigin, "GET"), ...noStore } });
}
