import { json } from "@/lib/api/guard";
import { ownerRoute } from "@/lib/api/owner";
import { MAX_PDF_BYTES } from "@/lib/cv/reader";
import { services } from "@/lib/server/services";

/**
 * Reads the owner's CV (a PDF, never stored) into notes for a personal site. The notes come back
 * to the chat box, where the owner can edit them before sending; nothing is built or charged here.
 */
export async function POST(request: Request, ctx: RouteContext<"/api/projects/[id]/cv">) {
  const { id } = await ctx.params;
  // A CV a few times a day is plenty; each read is a small AI call paid by Gojoline.
  const r = await ownerRoute(id, { mutating: true, limit: { name: "cv-read", perHour: 6 } });
  if (!r.ok) return r.response;
  // And at most 10 a day per owner: each read is paid by Gojoline, not with the owner's changes.
  const daily = await services().rateLimiter.hit(`cv:day:${r.user.id}`, 10, 86_400_000);
  if (!daily.allowed) return json(429, { error: "rate" });
  const reader = services().cv;
  if (!reader) return json(503, { error: "unavailable" });
  // A length is required, so a chunked body can't be buffered before its size is known.
  const length = Number(request.headers.get("content-length") ?? NaN);
  if (!Number.isFinite(length)) return json(411, { error: "length_required" });
  if (length > MAX_PDF_BYTES + 100_000) return json(413, { error: "too_large" });
  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) return json(400, { error: "not_pdf" });
  if (file.size > MAX_PDF_BYTES) return json(413, { error: "too_large" });
  const result = await reader.read(Buffer.from(await file.arrayBuffer()), { userId: r.user.id, projectId: id });
  if (!result.ok) return json(result.reason === "failed" ? 502 : 422, { error: result.reason });
  return json(200, { notes: result.notes });
}
