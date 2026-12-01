import { PUBLISH_STAGES, type PublishStage } from "@/lib/publish/progress";

export type PublishAnswer = { status: number; url?: unknown; slug?: unknown; publishedVersion?: unknown; error?: unknown };

/**
 * Reads the publish route's progress lines (`{type:"stage"}` as the server reaches each stage,
 * then one `{type:"result"}`), telling `onStage` about each known stage. A stream that ends
 * without a result (the connection dropped) answers "failed".
 */
export async function readProgress(res: Response, onStage: (stage: PublishStage) => void): Promise<PublishAnswer> {
  const reader = res.body?.getReader();
  if (!reader) return { status: 502, error: "failed" };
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
    if (event.type === "stage" && PUBLISH_STAGES.includes(event.stage as PublishStage)) onStage(event.stage as PublishStage);
    if (event.type === "result" && typeof event.status === "number") answer = { ...event, status: event.status };
  };
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    lines.forEach(line);
  }
  line(buffer + decoder.decode());
  return answer ?? { status: 502, error: "failed" };
}
