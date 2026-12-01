import { z } from "zod";
import { json } from "@/lib/api/guard";
import { readJsonCapped } from "@/lib/api/body";
import { ownerRoute } from "@/lib/api/owner";
import { phoneNorm } from "@/lib/bookings/public";
import { services } from "@/lib/server/services";

/** The phones the owner blocked from booking on this site (last 9 digits); add or remove one. */
const body = z.object({ phone: z.string().trim().regex(/^[+\d][\d\s\-()]{5,20}$/), on: z.boolean() }).strict();

export async function GET(_request: Request, ctx: RouteContext<"/api/projects/[id]/bookings/blocks">) {
  const { id } = await ctx.params;
  const r = await ownerRoute(id, { mutating: false });
  if (!r.ok) return r.response;
  return json(200, { blocked: await services().bookings.blocked(r.user.id, id) });
}

export async function POST(request: Request, ctx: RouteContext<"/api/projects/[id]/bookings/blocks">) {
  const { id } = await ctx.params;
  const r = await ownerRoute(id, { mutating: true, limit: { name: "booking-blocks", perHour: 200 } });
  if (!r.ok) return r.response;
  const raw = await readJsonCapped(request, 200);
  if (raw.tooLarge) return json(413, { error: "too_large" });
  const parsed = body.safeParse(raw.value);
  if (!parsed.success) return json(400, { error: "invalid" });
  const svc = services();
  if (!(await svc.bookings.setBlocked(r.user.id, id, phoneNorm(parsed.data.phone), parsed.data.on))) return json(409, { error: "full" });
  return json(200, { blocked: await svc.bookings.blocked(r.user.id, id) });
}
