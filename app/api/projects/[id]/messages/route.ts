import { ndjsonSender } from "@/lib/builder/stream";
import { z } from "zod";
import { json, guardBuilder } from "@/lib/api/guard";
import { sendOwnerMessage, type BuilderEvent } from "@/lib/builder/service";
import { businessProfileSchema } from "@/lib/builder/profile-schema";

export const maxDuration = 300;

const body = z
  .object({
    text: z.string().trim().min(1).max(4000),
    /** Chosen before the first build: which languages the site should have. */
    languages: z.array(z.enum(["en", "am"])).min(1).max(2).refine((l) => new Set(l).size === l.length).optional(),
    /** Sent again after "Go ahead": the size the owner agreed to. The server sizes the request itself. */
    confirmSize: z.enum(["medium", "large"]).optional(),
    /** The changes shown when the owner agreed; a higher cost now asks again. */
    confirmCost: z.number().int().min(1).max(50).optional(),
    /** The details the owner checked before the first build (ignored once the site has a version). */
    profile: businessProfileSchema.optional(),
  })
  .strict();
const idSchema = z.uuid();

/** Streams agent progress as newline-delimited JSON events. */
export async function POST(request: Request, ctx: RouteContext<"/api/projects/[id]/messages">) {
  const { id } = await ctx.params;
  if (!idSchema.safeParse(id).success) return json(404, { error: "not_found" });
  const g = await guardBuilder({ mutating: true, limit: { name: "ai-message", perHour: 40 } });
  if (!g.ok) return g.response;
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return json(400, { error: "invalid" });
  if (!(await g.builder.store.getProject(g.owner, id))) return json(404, { error: "not_found" });

  let out: ReturnType<typeof ndjsonSender> | undefined;
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      out = ndjsonSender(controller);
      const send = (event: BuilderEvent) => out?.send(event);
      // No abort signal: if the phone drops the connection, the change (already paid for) still
      // finishes and is saved; the owner sees it when they come back.
      await sendOwnerMessage(g.builder, { ownerId: g.owner, projectId: id, text: parsed.data.text, languages: parsed.data.languages, confirmSize: parsed.data.confirmSize, confirmCost: parsed.data.confirmCost, profile: parsed.data.profile, onEvent: send });
      out.close();
    },
    cancel() {
      out?.cancel();
    },
  });
  return new Response(stream, {
    headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store", "X-Accel-Buffering": "no" },
  });
}
