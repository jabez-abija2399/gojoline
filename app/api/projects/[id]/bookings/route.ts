import { z } from "zod";
import { json } from "@/lib/api/guard";
import { ownerRoute } from "@/lib/api/owner";
import { BOOKING_VIEWS, ownerBookingList } from "@/lib/bookings/owner";
import { services } from "@/lib/server/services";

/**
 * The owner's bookings for one site by view (upcoming, today, waiting, past, cancelled, all). The
 * dashboard renders the first page on the server; this serves the other views.
 */
const query = z.object({ view: z.enum(BOOKING_VIEWS).default("upcoming") }).strict();

export async function GET(request: Request, ctx: RouteContext<"/api/projects/[id]/bookings">) {
  const { id } = await ctx.params;
  const r = await ownerRoute(id, { mutating: false });
  if (!r.ok) return r.response;
  const q = query.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!q.success) return json(400, { error: "invalid" });
  return json(200, await ownerBookingList(services().bookings, r.user.id, id, q.data.view));
}
