import { describe, expect, it } from "vitest";
import { checkLost, readProgress } from "@/components/builder/publish-progress";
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

  it("says the connection was lost (not that the publish failed) when the stream ends without a result", async () => {
    expect(await readProgress(stream(['{"type":"stage","stage":"building"}\n']), () => undefined)).toEqual({ status: 0, error: "lost", lastStage: "building" });
    expect(await readProgress(stream(['{"type":"stage","stage":"going_live"}\n{"type":"result","status":502,"error":"failed"}\n']), () => undefined)).toMatchObject({ status: 502, error: "failed", lastStage: "going_live" });
  });

  it("gives up on a stream that goes quiet, but heartbeats keep it alive", async () => {
    let push: (s: string) => void = () => undefined;
    let end: () => void = () => undefined;
    const live = new Response(
      new ReadableStream<Uint8Array>({
        start(c) {
          push = (s) => c.enqueue(new TextEncoder().encode(s));
          end = () => c.close();
        },
      }),
    );
    const reading = readProgress(live, () => undefined, 60);
    push('{"type":"stage","stage":"building"}\n');
    for (let i = 0; i < 4; i++) {
      await new Promise((r) => setTimeout(r, 30));
      push('{"type":"ping"}\n');
    }
    push('{"type":"result","status":200,"url":"https://a.afridea.et"}\n');
    end();
    expect(await reading).toMatchObject({ status: 200 });
    const quiet = new Response(new ReadableStream<Uint8Array>({ start(c) { c.enqueue(new TextEncoder().encode('{"type":"stage","stage":"checking"}\n')); } }));
    expect(await readProgress(quiet, () => undefined, 50)).toEqual({ status: 0, error: "lost", lastStage: "checking" });
  });
});

describe("checking a lost publish", () => {
  const info = (publishedAt: string | null) => (async () => new Response(JSON.stringify({ status: publishedAt ? "published" : "pending", url: "https://a.afridea.et", slug: "a", publishedVersion: 3, publishedAt }))) as unknown as typeof fetch;

  it("finds the publish once the site's last publish time moved on", async () => {
    expect(await checkLost("p", "2026-12-01T10:00:00.000Z", { waits: [0], fetchImpl: info("2026-12-01T10:05:00.000Z") })).toEqual({ url: "https://a.afridea.et", slug: "a", publishedVersion: 3 });
    expect(await checkLost("p", null, { waits: [0], fetchImpl: info("2026-12-01T10:05:00.000Z") })).not.toBeNull();
  });

  it("reports nothing when it did not go online (asking twice)", async () => {
    let asked = 0;
    const same = (async () => {
      asked++;
      return new Response(JSON.stringify({ status: "published", url: "https://a.afridea.et", publishedAt: "2026-12-01T10:00:00.000Z" }));
    }) as unknown as typeof fetch;
    expect(await checkLost("p", "2026-12-01T10:00:00.000Z", { waits: [0, 0], fetchImpl: same })).toBeNull();
    expect(asked).toBe(2);
    expect(await checkLost("p", null, { waits: [0], fetchImpl: info(null) })).toBeNull();
  });
});
