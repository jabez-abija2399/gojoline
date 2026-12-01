import { z } from "zod";
import { json } from "@/lib/api/guard";
import { readJsonCapped } from "@/lib/api/body";
import { ownerRoute } from "@/lib/api/owner";
import { parseBookingNumber } from "@/lib/bookings/number";
import { bookingEventJson, ownerBookingJson } from "@/lib/bookings/owner";
import { phoneNorm } from "@/lib/bookings/public";
import { services } from "@/lib/server/services";

/**
 * One booking for its owner (contact and history), and Confirm / Done / No-show / Cancel
 * (lib/bookings/status.ts). Against a flood: `cancel_phone` cancels every open request from this
 * booking's phone, `block` also stops that phone from booking on this site.
 */
type Ctx = RouteContext<"/api/projects/[id]/bookings/[number]">;
const body = z.object({ action: z.enum(["confirm", "done", "no_show", "cancel", "cancel_phone", "block"]) }).strict();

export async function GET(_request: Request, ctx: Ctx) {
  const { id, number } = await ctx.params;
  const r = await ownerRoute(id, { mutating: false });
  if (!r.ok) return r.response;
  const seq = parseBookingNumber(number);
  const got = seq ? await services().bookings.get(r.user.id, id, seq) : null;
  if (!got) return json(404, { error: "not_found" });
  return json(200, { booking: ownerBookingJson(got.booking), events: got.events.map(bookingEventJson) });
}

export async function POST(request: Request, ctx: Ctx) {
  const { id, number } = await ctx.params;
  const r = await ownerRoute(id, { mutating: true, limit: { name: "bookings", perHour: 600 } });
  if (!r.ok) return r.response;
  const raw = await readJsonCapped(request, 200);
  if (raw.tooLarge) return json(413, { error: "too_large" });
  const parsed = body.safeParse(raw.value);
  const seq = parseBookingNumber(number);
  if (!parsed.success || !seq) return json(400, { error: "invalid" });
  const svc = services();
  const action = parsed.data.action;
  if (action === "cancel_phone" || action === "block") {
    const got = await svc.bookings.get(r.user.id, id, seq);
    const phone = got?.booking.phone ? phoneNorm(got.booking.phone) : "";
    if (!got || phone.length < 6) return json(404, { error: "not_found" });
    if (action === "block" && !(await svc.bookings.setBlocked(r.user.id, id, phone, true))) return json(409, { error: "full" });
    const cancelled = await svc.bookings.cancelRequestsFromPhone(r.user.id, id, phone);
    svc.bookingReads.forget(id);
    const now = await svc.bookings.get(r.user.id, id, seq);
    return json(200, { cancelled, blocked: action === "block", booking: now ? ownerBookingJson(now.booking) : null });
  }
  const result = await svc.bookings.act(r.user.id, id, seq, action);
  if (!result.ok) return json(result.error === "not_found" ? 404 : 409, { error: result.error, status: result.status ?? null });
  // A cancel frees the time: the site's open times show it at once from this server.
  svc.bookingReads.forget(id);
  return json(200, { booking: ownerBookingJson(result.booking) });
}
