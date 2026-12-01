import { z } from "zod";
import { json } from "@/lib/api/guard";
import { ownerRoute } from "@/lib/api/owner";
import { addisDay } from "@/lib/dashboard/stats";
import { FILTER_STATUSES, ORDER_FILTERS, ownerOrderJson } from "@/lib/orders/owner";
import { services } from "@/lib/server/services";

/**
 * The owner's orders for one site, newest first, by status filter (open, waiting, done, cancelled,
 * all), each with the other orders that claim the same transaction ID, and how many orders the
 * site's limits refused today (a flood signal).
 */
const query = z.object({ status: z.enum(ORDER_FILTERS).default("open") }).strict();

export async function GET(request: Request, ctx: RouteContext<"/api/projects/[id]/orders">) {
  const { id } = await ctx.params;
  const r = await ownerRoute(id, { mutating: false });
  if (!r.ok) return r.response;
  const q = query.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!q.success) return json(400, { error: "invalid" });
  const store = services().orders;
  const [orders, waiting, reused, blocked] = await Promise.all([
    store.list(r.user.id, id, { statuses: FILTER_STATUSES[q.data.status], limit: 100 }),
    store.waiting(r.user.id, id),
    store.reusedRefs(r.user.id, id),
    store.blockedOn(r.user.id, id, addisDay(Date.now())),
  ]);
  // Whether the site has any order at all (the dashboard shows Orders only then, or when some were refused).
  const any = orders.length > 0 || blocked > 0 || (await store.list(r.user.id, id, { limit: 1 })).length > 0;
  return json(200, { orders: orders.map((o) => ownerOrderJson(o, o.txRef ? reused.get(o.txRef) : [])), waiting, any, blocked });
}
