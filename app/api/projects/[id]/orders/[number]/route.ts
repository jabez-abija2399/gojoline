import { z } from "zod";
import { json } from "@/lib/api/guard";
import { readJsonCapped } from "@/lib/api/body";
import { ownerRoute } from "@/lib/api/owner";
import { parseOrderNumber } from "@/lib/orders/number";
import { eventJson, ownerOrderJson } from "@/lib/orders/owner";
import { services } from "@/lib/server/services";

/**
 * One order for its owner: lines, total, contact, transaction reference and what happened; and the
 * owner's Confirm payment / Ready / Delivered / Cancel. The status rules live in lib/orders/status.ts
 * (a customer's claim never confirms; `paid` is for a payment provider only).
 */
type Ctx = RouteContext<"/api/projects/[id]/orders/[number]">;
const body = z.object({ action: z.enum(["confirm", "ready", "deliver", "cancel"]) }).strict();

export async function GET(_request: Request, ctx: Ctx) {
  const { id, number } = await ctx.params;
  const r = await ownerRoute(id, { mutating: false });
  if (!r.ok) return r.response;
  const seq = parseOrderNumber(number);
  const got = seq ? await services().orders.get(r.user.id, id, seq) : null;
  if (!got) return json(404, { error: "not_found" });
  return json(200, { order: ownerOrderJson(got.order), events: got.events.map(eventJson) });
}

export async function POST(request: Request, ctx: Ctx) {
  const { id, number } = await ctx.params;
  const r = await ownerRoute(id, { mutating: true, limit: { name: "orders", perHour: 600 } });
  if (!r.ok) return r.response;
  const raw = await readJsonCapped(request, 500);
  if (raw.tooLarge) return json(413, { error: "too_large" });
  const parsed = body.safeParse(raw.value);
  const seq = parseOrderNumber(number);
  if (!parsed.success || !seq) return json(400, { error: "invalid" });
  const result = await services().orders.act(r.user.id, id, seq, parsed.data.action);
  if (!result.ok) return json(result.error === "not_found" ? 404 : 409, { error: result.error, status: result.status ?? null });
  return json(200, { order: ownerOrderJson(result.order) });
}
