import { json } from "@/lib/api/guard";
import { readJsonCapped } from "@/lib/api/body";
import { ownerRoute } from "@/lib/api/owner";
import { bookingSetupSchema, keyServices } from "@/lib/bookings/settings";
import { bookingSetupView } from "@/lib/bookings/setup-view";
import { services } from "@/lib/server/services";

/**
 * The owner's booking setup: on/off, weekly hours, step, capacity, lead time, horizon, cancel
 * cut-off, days off and the bookable services. GET also says whether the site is live and has a
 * booking section, and offers the services found on the published site to start from.
 */
export async function GET(_request: Request, ctx: RouteContext<"/api/projects/[id]/bookings/settings">) {
  const { id } = await ctx.params;
  const r = await ownerRoute(id, { mutating: false });
  if (!r.ok) return r.response;
  const view = await bookingSetupView(r.user.id, id);
  return view ? json(200, view) : json(404, { error: "not_found" });
}

export async function PUT(request: Request, ctx: RouteContext<"/api/projects/[id]/bookings/settings">) {
  const { id } = await ctx.params;
  const r = await ownerRoute(id, { mutating: true, limit: { name: "booking-setup", perHour: 120 } });
  if (!r.ok) return r.response;
  const raw = await readJsonCapped(request, 20_000);
  if (raw.tooLarge) return json(413, { error: "too_large" });
  const parsed = bookingSetupSchema.safeParse(raw.value);
  if (!parsed.success) return json(400, { error: "invalid", path: parsed.error.issues[0]?.path.join(".") ?? "", reason: parsed.error.issues[0]?.message ?? "" });
  const list = keyServices(parsed.data.services);
  // Service names reach the live site: the same checks as the owner's other public words.
  const names = list.flatMap((s) => [s.name.en ?? "", s.name.am ?? ""]).filter(Boolean);
  if (names.length && !(await services().checkText(names, { userId: r.user.id, projectId: id })).ok) return json(422, { error: "blocked" });
  const svc = services();
  if (!(await svc.bookings.saveSetup(r.user.id, id, parsed.data.settings, list))) return json(404, { error: "not_found" });
  svc.bookingReads.forget(id);
  return json(200, { settings: parsed.data.settings, services: list });
}
