import { z } from "zod";
import { json } from "@/lib/api/guard";
import { readJsonCapped } from "@/lib/api/body";
import { ownerRoute } from "@/lib/api/owner";
import { parseOrderNumber } from "@/lib/orders/number";
import { eventJson, ownerAct, ownerOrderJson } from "@/lib/orders/owner";
import { services } from "@/lib/server/services";

/**
 * One order for its owner: lines, total, contact, transaction reference (and other orders that
 * claim the same one) and what happened; and the owner's Confirm payment / Ready / Delivered /
 * Cancel. Confirming a reused transaction ID needs `reusedOk` (the owner ticked that one transfer
 * pays both). The status rules live in lib/orders/status.ts.
 */
type Ctx = RouteContext<"/api/projects/[id]/orders/[number]">;
// `seenRef`: the transaction ID the owner looked at (a confirm applies only to that one).
const body = z.object({ action: z.enum(["confirm", "ready", "deliver", "cancel"]), reusedOk: z.boolean().optional(), seenRef: z.string().max(40).nullable().optional() }).strict();

export async function GET(_request: Request, ctx: Ctx) {
  const { id, number } = await ctx.params;
  const r = await ownerRoute(id, { mutating: false });
  if (!r.ok) return r.response;
  const seq = parseOrderNumber(number);
  const store = services().orders;
  const got = seq ? await store.get(r.user.id, id, seq) : null;
  if (!got) return json(404, { error: "not_found" });
  const usedOn = got.order.txRef ? await store.refUsedOn(id, got.order.txRef, got.order.seq) : [];
  return json(200, { order: ownerOrderJson(got.order, usedOn), events: got.events.map(eventJson) });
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
  const result = await ownerAct(services().orders, r.user.id, id, seq, parsed.data.action, { reusedOk: parsed.data.reusedOk === true, seenRef: parsed.data.seenRef });
  if (!result.ok) {
    if (result.error === "ref_reused") return json(409, { error: "ref_reused", usedOn: result.usedOn });
    return json(result.error === "not_found" ? 404 : 409, { error: result.error, status: result.status ?? null });
  }
  return json(200, { order: ownerOrderJson(result.order) });
}
