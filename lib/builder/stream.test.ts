import { describe, expect, it } from "vitest";
import { ndjsonSender } from "./stream";

describe("ndjsonSender", () => {
  it("sends one JSON line per event", async () => {
    let s!: ReturnType<typeof ndjsonSender>;
    const stream = new ReadableStream<Uint8Array>({ start: (c) => void (s = ndjsonSender(c)) });
    s.send({ type: "a" });
    s.send({ type: "b" });
    s.close();
    expect(await new Response(stream).text()).toBe('{"type":"a"}\n{"type":"b"}\n');
  });

  // Regression (Sentry GOJOLINE-6): the phone dropped the connection mid-change and the next
  // progress line threw "Controller is already closed", failing the whole change.
  it("keeps quiet after the client goes away", async () => {
    let s!: ReturnType<typeof ndjsonSender>;
    const stream = new ReadableStream<Uint8Array>({ start: (c) => void (s = ndjsonSender(c)), cancel: () => s.cancel() });
    await stream.cancel();
    expect(() => s.send({ type: "late" })).not.toThrow();
    expect(() => s.close()).not.toThrow();
  });

  it("survives a controller that was closed underneath it", () => {
    let s!: ReturnType<typeof ndjsonSender>;
    let ctrl!: ReadableStreamDefaultController<Uint8Array>;
    new ReadableStream<Uint8Array>({ start: (c) => void ((ctrl = c), (s = ndjsonSender(c))) });
    ctrl.close();
    expect(() => s.send({ type: "late" })).not.toThrow();
    expect(() => s.close()).not.toThrow();
  });
});
