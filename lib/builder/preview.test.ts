import { describe, expect, it } from "vitest";
import { MemoryLock } from "@/lib/lock";
import { MemoryProjectStore } from "@/lib/projects/memory-store";
import { MemorySandboxProvider } from "@/lib/providers/sandbox/memory";
import { openPreview } from "./preview";

describe("openPreview", () => {
  it("writes the latest version into the shared sandbox only while it holds the project", async () => {
    const store = new MemoryProjectStore();
    const sandboxes = new MemorySandboxProvider({});
    const lock = new MemoryLock();
    const p = await store.createProject("alice", { name: "Selam", locale: "en" });
    await store.addVersion("alice", { projectId: p.id, summary: "v1", files: { "src/site.json": '{"v":1}' } });
    const deps = { store, sandboxes, lock };
    expect(await openPreview(deps, "alice", p.id)).toContain(p.id);
    const sb = await sandboxes.open(p.id, null);
    expect(await sb.readFile("src/site.json")).toBe('{"v":1}');

    // A publish holds the project and has its own files in the sandbox: the preview leaves them.
    await sb.writeFile("src/site.json", '{"publishing":true}');
    const token = await lock.acquire(`project:${p.id}`, 60_000);
    await store.addVersion("alice", { projectId: p.id, summary: "v2", files: { "src/site.json": '{"v":2}' } });
    expect(await openPreview(deps, "alice", p.id)).toContain(p.id);
    expect(await sb.readFile("src/site.json")).toBe('{"publishing":true}');
    await lock.release(`project:${p.id}`, token!);

    // Free again: the preview shows the latest version, and lets go of the project.
    await openPreview(deps, "alice", p.id);
    expect(await sb.readFile("src/site.json")).toBe('{"v":2}');
    expect(await lock.acquire(`project:${p.id}`, 1000)).not.toBeNull();
  });

  it("warms the preview of a workspace it opened, never while another holds the project", async () => {
    const store = new MemoryProjectStore();
    const memory = new MemorySandboxProvider({});
    const lock = new MemoryLock();
    const p = await store.createProject("alice", { name: "Selam", locale: "en" });
    await store.addVersion("alice", { projectId: p.id, summary: "v1", files: { "src/site.json": '{"v":1}' } });
    let warmed = 0;
    const sandboxes = {
      open: async (id: string, files: Record<string, string> | null) => Object.assign(await memory.open(id, files), { warmPreview: async () => void warmed++ }),
    } as unknown as MemorySandboxProvider;
    const deps = { store, sandboxes, lock };
    await openPreview(deps, "alice", p.id);
    expect(warmed).toBe(1);
    const token = await lock.acquire(`project:${p.id}`, 60_000);
    await openPreview(deps, "alice", p.id);
    expect(warmed).toBe(1);
    await lock.release(`project:${p.id}`, token!);
  });
});
