import { z } from "zod";
import { allowedOrigin, cors } from "@/lib/cloud/cors";
import { ipAllowed } from "@/lib/cloud/ip-limit";
import { publicOrderDeps } from "@/lib/orders/deps";
import { trackOrder } from "@/lib/orders/public";
import { clientIp } from "@/lib/server/request";
import { services } from "@/lib/server/services";

/**
 * Public Data API: the site's order page reads an order's status with its secret in the
 * `X-Order-Token` header (never in the address, so it stays out of logs and error reports) and the
 * site key in `X-Site-Key` (or `?key=`). Never the customer's phone, address or note. Not cached
 * anywhere: the status changes.
 */
type Ctx = RouteContext<"/api/public/sites/[siteId]/orders/[number]">;
const ids = z.object({ siteId: z.uuid(), number: z.string().max(12) });
// A secret in the query (`?t=`) is refused: it would be logged on the way.
const query = z.object({ key: z.string().max(64).optional() }).strict();
const noStore = { "Cache-Control": "no-store" };

export async function OPTIONS(request: Request, ctx: Ctx) {
  const params = ids.safeParse(await ctx.params);
  if (!(await ipAllowed(services().rateLimiter, "orders", await clientIp(), 60))) return new Response(null, { status: 429 });
  const site = params.success ? (await services().publicSites.get(params.data.siteId))?.site : null;
  const allowed = allowedOrigin(site ?? null, request.headers.get("origin"));
  return new Response(null, { status: allowed ? 204 : 403, headers: cors(allowed, "GET") });
}

export async function GET(request: Request, ctx: Ctx) {
  const params = ids.safeParse(await ctx.params);
  const deps = publicOrderDeps();
  if (!params.success || !deps) return Response.json({ error: "not_found" }, { status: 404, headers: noStore });
  const ip = await clientIp();
  if (!(await ipAllowed(deps.limiter, "order-track", ip, 120))) return Response.json({ error: "too_many" }, { status: 429, headers: noStore });
  const q = query.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!q.success) return Response.json({ error: "invalid" }, { status: 400, headers: noStore });
  const svc = services();
  // The site's status, key and addresses from the minute-long public cache (a refresh isn't a site query).
  const result = await trackOrder(
    { ...deps, site: async (id) => (await svc.publicSites.get(id))?.site ?? null },
    { projectId: params.data.siteId, origin: request.headers.get("origin"), siteKey: q.data.key ?? request.headers.get("x-site-key"), ip, number: params.data.number, token: request.headers.get("x-order-token") },
  );
  return Response.json(result.body, { status: result.status, headers: { ...cors(result.allowOrigin, "GET"), ...noStore } });
}
