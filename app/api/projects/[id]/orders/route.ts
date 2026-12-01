import { z } from "zod";
import { json } from "@/lib/api/guard";
import { ownerRoute } from "@/lib/api/owner";
import { FILTER_STATUSES, ORDER_FILTERS, ownerOrderJson } from "@/lib/orders/owner";
import { services } from "@/lib/server/services";

/** The owner's orders for one site, newest first, by status filter (open, waiting, done, cancelled, all). */
const query = z.object({ status: z.enum(ORDER_FILTERS).default("open") }).strict();

export async function GET(request: Request, ctx: RouteContext<"/api/projects/[id]/orders">) {
  const { id } = await ctx.params;
  const r = await ownerRoute(id, { mutating: false });
  if (!r.ok) return r.response;
  const q = query.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!q.success) return json(400, { error: "invalid" });
  const store = services().orders;
  const [orders, waiting] = await Promise.all([store.list(r.user.id, id, { statuses: FILTER_STATUSES[q.data.status], limit: 100 }), store.waiting(r.user.id, id)]);
  // Whether the site has any order at all (the dashboard shows Orders only then).
  const any = orders.length > 0 || (await store.list(r.user.id, id, { limit: 1 })).length > 0;
  return json(200, { orders: orders.map(ownerOrderJson), waiting, any });
}
