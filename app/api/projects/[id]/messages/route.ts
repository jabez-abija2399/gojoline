import { ndjsonSender } from "@/lib/builder/stream";
import { after } from "next/server";
import { z } from "zod";
import { json, guardBuilder } from "@/lib/api/guard";
import { sendOwnerMessage, type BuilderEvent } from "@/lib/builder/service";
import { businessProfileSchema } from "@/lib/builder/profile-schema";
import { tellBuildEnded } from "@/lib/telegram/build-ended";
import { services } from "@/lib/server/services";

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
  const project = await g.builder.store.getProject(g.owner, id);
  if (!project) return json(404, { error: "not_found" });

  let out: ReturnType<typeof ndjsonSender> | undefined;
  // The owner closed the page (or lost the connection) before the change ended.
  let left = false;
  let last: BuilderEvent | null = null;
  let ended!: () => void;
  const run = new Promise<void>((resolve) => (ended = resolve));
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      out = ndjsonSender(controller);
      const send = (event: BuilderEvent) => {
        if (event.type === "done" || event.type === "error" || event.type === "needs_confirm") last = event;
        out?.send(event);
      };
      // No abort signal: if the phone drops the connection, the change (already paid for) still
      // finishes and is saved; the owner sees it when they come back.
      try {
        await sendOwnerMessage(g.builder, { ownerId: g.owner, projectId: id, text: parsed.data.text, languages: parsed.data.languages, confirmSize: parsed.data.confirmSize, confirmCost: parsed.data.confirmCost, profile: parsed.data.profile, onEvent: send });
        out.close();
      } finally {
        ended();
      }
    },
    cancel() {
      left = true;
      out?.cancel();
    },
  });
  // Kept alive past the response: the run itself, then (if nobody is watching any more) how it ended,
  // on Telegram where the plan allows it.
  after(async () => {
    await run;
    const tg = services().telegram;
    if (!left || !tg) return;
    const ending = last as BuilderEvent | null;
    const siteName = (ending?.type === "done" && ending.siteName) || project.name || "";
    await tellBuildEnded({ store: tg.store, client: tg.client, entitlements: services().entitlements, appUrl: (process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000").replace(/\/$/, "") }, { ownerId: g.owner, projectId: id, siteName, last: ending });
  });
  return new Response(stream, {
    headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store", "X-Accel-Buffering": "no" },
  });
}
