import { z } from "zod";
import { json } from "@/lib/api/guard";
import { ownerRoute } from "@/lib/api/owner";
import { ORDER_FILTERS } from "@/lib/orders/owner";
import { ownerOrderList } from "@/lib/orders/owner-list";
import { services } from "@/lib/server/services";

/**
 * The owner's orders for one site, newest first, by status filter (open, waiting, done, cancelled,
 * all), each with the other orders that claim the same transaction ID, and how many orders the
 * site's limits refused today. The dashboard renders the first page on the server; this serves the
 * filters.
 */
const query = z.object({ status: z.enum(ORDER_FILTERS).default("open") }).strict();

export async function GET(request: Request, ctx: RouteContext<"/api/projects/[id]/orders">) {
  const { id } = await ctx.params;
  const r = await ownerRoute(id, { mutating: false });
  if (!r.ok) return r.response;
  const q = query.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!q.success) return json(400, { error: "invalid" });
  return json(200, await ownerOrderList(services().orders, r.user.id, id, q.data.status));
}
