import { describe, expect, it } from "vitest";
import { readProgress } from "@/components/builder/publish-progress";
import { publishProgress, type PublishStage } from "./progress";

describe("publish progress", () => {
  it("tells the listener each stage and times them", () => {
    let t = 1000;
    const seen: PublishStage[] = [];
    const p = publishProgress((s) => seen.push(s), () => t);
    p.stage("preparing");
    t += 50;
    p.stage("building");
    t += 7000;
    p.stage("checking");
    t += 900;
    p.stage("going_live");
    t += 120;
    expect(seen).toEqual(["preparing", "building", "checking", "going_live"]);
    expect(p.timings()).toEqual({ preparing: 50, building: 7000, checking: 900, going_live: 120, total: 8070 });
  });

  it("never lets a listener that fails stop the publish", () => {
    const p = publishProgress(() => {
      throw new Error("gone");
    });
    expect(() => p.stage("building")).not.toThrow();
  });
});

const stream = (chunks: string[]) =>
  new Response(
    new ReadableStream<Uint8Array>({
      start(c) {
        for (const s of chunks) c.enqueue(new TextEncoder().encode(s));
        c.close();
      },
    }),
  );

describe("reading the publish route's progress lines", () => {
  it("reports known stages in order and returns the answer, across split chunks", async () => {
    const seen: string[] = [];
    const answer = await readProgress(stream(['{"type":"stage","stage":"prep', 'aring"}\n{"type":"stage","stage":"building"}\n{"type":"stage","stage":"bogus"}\nnot json\n', '{"type":"result","status":200,"url":"https://a.afridea.et","slug":"a","publishedVersion":3}']), (s) => seen.push(s));
    expect(seen).toEqual(["preparing", "building"]);
    expect(answer).toMatchObject({ status: 200, url: "https://a.afridea.et", slug: "a", publishedVersion: 3 });
  });

  it("answers failed when the stream ends without a result", async () => {
    expect(await readProgress(stream(['{"type":"stage","stage":"building"}\n']), () => undefined)).toEqual({ status: 502, error: "failed" });
    expect(await readProgress(stream(['{"type":"result","status":409,"error":"blocked"}\n']), () => undefined)).toMatchObject({ status: 409, error: "blocked" });
  });
});
