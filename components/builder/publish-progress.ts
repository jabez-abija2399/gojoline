import { PUBLISH_STAGES, type PublishStage } from "@/lib/publish/progress";

/**
 * The publish route's answer. `status: 0, error: "lost"`: the stream ended or went quiet before
 * the answer (the publish may still finish on the server), with the last stage it reported.
 */
export type PublishAnswer = { status: number; url?: unknown; slug?: unknown; publishedVersion?: unknown; error?: unknown; lastStage?: PublishStage; where?: unknown };

/** The server sends a line at least every 15 s while it works; this long without one means the connection is gone. */
export const IDLE_MS = 90_000;

/**
 * Reads the publish route's progress lines (`{type:"stage"}` as the server reaches each stage,
 * `{type:"ping"}` while a stage takes long, then one `{type:"result"}`), telling `onStage` about
 * each known stage.
 */
export async function readProgress(res: Response, onStage: (stage: PublishStage) => void, idleMs = IDLE_MS): Promise<PublishAnswer> {
  const reader = res.body?.getReader();
  let lastStage: PublishStage | undefined;
  const lost = (): PublishAnswer => ({ status: 0, error: "lost", ...(lastStage ? { lastStage } : {}) });
  if (!reader) return lost();
  const decoder = new TextDecoder();
  let buffer = "";
  let answer: PublishAnswer | null = null;
  const line = (text: string) => {
    if (!text.trim()) return;
    let event: { type?: unknown; stage?: unknown; status?: unknown } & Record<string, unknown>;
    try {
      event = JSON.parse(text) as typeof event;
    } catch {
      return;
    }
    if (event.type === "stage" && PUBLISH_STAGES.includes(event.stage as PublishStage)) {
      lastStage = event.stage as PublishStage;
      onStage(lastStage);
    }
    if (event.type === "result" && typeof event.status === "number") answer = { ...event, status: event.status, ...(lastStage ? { lastStage } : {}) };
  };
  let timer: ReturnType<typeof setTimeout> | undefined;
  let rearm: () => void = () => undefined;
  const quiet = new Promise<"idle">((resolve) => {
    rearm = () => {
      clearTimeout(timer);
      timer = setTimeout(() => resolve("idle"), idleMs);
    };
    rearm();
  });
  try {
    for (;;) {
      const next = await Promise.race([reader.read(), quiet]);
      if (next === "idle") {
        void reader.cancel().catch(() => undefined);
        return answer ?? lost();
      }
      if (next.done) break;
      rearm();
      buffer += decoder.decode(next.value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";
      lines.forEach(line);
    }
    line(buffer + decoder.decode());
  } catch {
    // The connection dropped mid-stream.
  } finally {
    clearTimeout(timer);
  }
  return answer ?? lost();
}

/**
 * After a lost connection: whether the publish went online anyway. Asks the publish info once or
 * twice, a few seconds apart, for a publish newer than `before` (the last publish time known when
 * the owner pressed Publish; null for a first publish).
 */
export async function checkLost(projectId: string, before: string | null, opts: { waits?: number[]; fetchImpl?: typeof fetch } = {}): Promise<{ url: string; slug: string; publishedVersion: number | null } | null> {
  for (const wait of opts.waits ?? [4000, 6000]) {
    await new Promise((r) => setTimeout(r, wait));
    const info = (await (opts.fetchImpl ?? fetch)(`/api/projects/${projectId}/publish`)
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null)) as { url?: unknown; slug?: unknown; status?: unknown; publishedVersion?: unknown; publishedAt?: unknown } | null;
    if (info?.status === "published" && typeof info.url === "string" && typeof info.publishedAt === "string" && info.publishedAt !== before) {
      return { url: info.url, slug: String(info.slug), publishedVersion: typeof info.publishedVersion === "number" ? info.publishedVersion : null };
    }
  }
  return null;
}
