import { z } from "zod";
import { readJsonCapped } from "@/lib/api/body";
import { publicBookingDeps } from "@/lib/bookings/deps";
import { cancelByCustomer } from "@/lib/bookings/public";
import { allowedOrigin, cors } from "@/lib/cloud/cors";
import { ipAllowed } from "@/lib/cloud/ip-limit";
import { clientIp } from "@/lib/server/request";
import { services } from "@/lib/server/services";

/**
 * Public Data API: the customer cancels their booking with its secret, until the shop's cut-off
 * before the start (409 `too_late` after it); the places go back to other customers at once.
 */
type Ctx = RouteContext<"/api/public/sites/[siteId]/bookings/[number]/cancel">;
const ids = z.object({ siteId: z.uuid(), number: z.string().max(12) });
const noStore = { "Cache-Control": "no-store" };

export async function OPTIONS(request: Request, ctx: Ctx) {
  const params = ids.safeParse(await ctx.params);
  if (!(await ipAllowed(services().rateLimiter, "bookings", await clientIp(), 60))) return new Response(null, { status: 429 });
  const site = params.success ? await services().cloud?.publicSite(params.data.siteId) : null;
  const allowed = allowedOrigin(site ?? null, request.headers.get("origin"));
  return new Response(null, { status: allowed ? 204 : 403, headers: cors(allowed, "POST") });
}

export async function POST(request: Request, ctx: Ctx) {
  const params = ids.safeParse(await ctx.params);
  const deps = publicBookingDeps();
  if (!params.success || !deps) return Response.json({ error: "not_found" }, { status: 404, headers: noStore });
  const ip = await clientIp();
  if (!(await ipAllowed(deps.limiter, "bookings", ip, 60))) return Response.json({ error: "too_many" }, { status: 429, headers: noStore });
  const body = await readJsonCapped(request, 500);
  const origin = request.headers.get("origin");
  if (body.tooLarge) return Response.json({ error: "too_large" }, { status: 413, headers: { ...cors(allowedOrigin(await deps.site(params.data.siteId), origin), "POST"), ...noStore } });
  const result = await cancelByCustomer(deps, { projectId: params.data.siteId, origin, siteKey: request.headers.get("x-site-key"), ip, number: params.data.number, body: body.value });
  return Response.json(result.body, { status: result.status, headers: { ...cors(result.allowOrigin, "POST"), ...noStore } });
}
