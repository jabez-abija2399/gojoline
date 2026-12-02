import { readFileSync } from "node:fs";
import sharp from "sharp";
import { beforeEach, describe, expect, it } from "vitest";
import type { BuilderDeps } from "@/lib/builder/service";
import { MemoryAssetStore } from "@/lib/cloud/assets";
import { extractForms } from "@/lib/cloud/forms";
import { MemoryLock } from "@/lib/lock";
import { MemoryProjectStore } from "@/lib/projects/memory-store";
import { DemoLLMProvider } from "@/lib/providers/llm/demo";
import { ScriptedLLMProvider, textBlock } from "@/lib/providers/llm/fake";
import { MemoryUsageLogger } from "@/lib/providers/llm/usage-log";
import { MemoryPublishProvider } from "@/lib/providers/publish/memory";
import { MemorySandboxProvider } from "@/lib/providers/sandbox/memory";
import { publishSite, type PublishDeps } from "@/lib/publish/service";
import { MemoryRateLimiter } from "@/lib/rate-limit";
import { MemorySiteStore } from "@/lib/sites/memory-store";
import { handleUpdate, type BotDeps } from "./bot";
import { MemoryTelegramClient } from "./client";
import { TelegramNotifier } from "./notifier";
import { MemoryTelegramStore } from "./store";
import { MemoryAvailabilityStore } from "@/lib/availability/store";
import { HeuristicSizer } from "@/lib/agent/size";
import { Billing } from "@/lib/billing/service";
import { MemoryBillingStore } from "@/lib/billing/store";

const starter = readFileSync("templates/site/src/site.json", "utf8");
let deps: BotDeps;
let client: MemoryTelegramClient;
let store: MemoryTelegramStore;
let builder: BuilderDeps;
let publish: PublishDeps;
let n = 0;
const msg = (text: string, extra: Record<string, unknown> = {}, chatId = 42, type = "private") => ({
  update_id: ++n,
  message: { chat: { id: chatId, type }, from: { username: "abebe" }, text, ...extra },
});
const last = () => client.sent.at(-1)?.html ?? "";

beforeEach(() => {
  client = new MemoryTelegramClient();
  store = new MemoryTelegramStore();
  const projects = new MemoryProjectStore();
  builder = {
    store: projects,
    sandboxes: new MemorySandboxProvider({ "src/site.json": starter }),
    llm: new DemoLLMProvider(),
    usage: new MemoryUsageLogger(),
    model: "claude-opus-5-5",
    lock: new MemoryLock(),
    assets: new MemoryAssetStore(),
  };
  publish = { store: projects, sites: new MemorySiteStore(), sandboxes: builder.sandboxes, publisher: new MemoryPublishProvider(), lock: builder.lock, appUrl: "https://gojoline.com", assets: builder.assets };
  deps = { store, client, builder, publish, limiter: new MemoryRateLimiter(), isVerified: async () => true, canEditByTelegram: async () => true };
});

async function linked(locale: "en" | "am" = "en") {
  const code = await store.createLinkCode("alice", locale);
  await handleUpdate(deps, msg(`/start ${code}`));
  return code;
}

describe("telegram bot", () => {
  it("links a chat with a one-time code, once", async () => {
    const code = await linked("am");
    expect(last()).toContain("ተገናኝቷል");
    expect((await store.byUser("alice"))?.chatId).toBe("42");
    await handleUpdate(deps, msg(`/start ${code}`, {}, 99));
    expect(last()).toContain("expired");
    expect(await store.byChat("99")).toBeNull();
  });

  it("an admin's code (Admin → Settings) links the chat for admin alerts", async () => {
    const code = await store.createLinkCode("boss", "en", { admin: true });
    await handleUpdate(deps, msg(`/start ${code}`, {}, 77));
    expect(last()).toContain("admin alerts");
    expect(await store.adminChats()).toEqual([{ userId: "boss", chatId: "77", locale: "en" }]);
    // An owner's code never turns admin alerts on.
    await linked();
    expect((await store.byUser("alice"))?.adminAlerts).toBe(false);
  });

  it("won't move a connected chat to another account", async () => {
    await linked();
    const other = await store.createLinkCode("mallory", "en");
    await handleUpdate(deps, msg(`/start ${other}`));
    expect(last()).toContain("already connected");
    expect((await store.byChat("42"))?.userId).toBe("alice");
  });

  it("tells the owner when an edit fails unexpectedly", async () => {
    await linked();
    await builder.store.createProject("alice", { name: "A", locale: "en" });
    deps.builder = { ...builder, sandboxes: { open: async () => { throw new Error("boom"); } } };
    await handleUpdate(deps, msg("make it blue"));
    expect(last()).toContain("couldn't make that change");
  });

  it("refuses edits on a plan without Telegram edits, and when the plan can't be checked", async () => {
    await linked();
    await builder.store.createProject("alice", { name: "A", locale: "en" });
    const versions = async () => (await builder.store.listVersions("alice", (await builder.store.listProjects("alice"))[0]!.id)).length;
    const before = await versions();
    deps.canEditByTelegram = async () => false;
    await handleUpdate(deps, msg("make it blue"));
    expect(last()).toContain("part of the Business plan");
    delete deps.canEditByTelegram;
    await handleUpdate(deps, msg("make it green"));
    expect(last()).toContain("part of the Business plan");
    expect(await versions()).toBe(before);
  });

  it("ignores repeated updates and group chats", async () => {
    await linked();
    const count = client.sent.length;
    const u = msg("/help");
    await handleUpdate(deps, u);
    await handleUpdate(deps, u);
    await handleUpdate(deps, msg("/help", {}, -100, "group"));
    expect(client.sent.length).toBe(count + 1);
  });

  it("asks unlinked chats to connect and never acts for them", async () => {
    await handleUpdate(deps, msg("make it green"));
    expect(last()).toContain("isn't connected");
  });

  it("edits the site through the agent and republishes it when live", async () => {
    await linked();
    const p = await builder.store.createProject("alice", { name: "Bole Buna", locale: "en" });
    await builder.store.addVersion("alice", { projectId: p.id, summary: "v1", files: { "src/site.json": starter } });
    await publishSite(publish, { id: "alice", verified: true }, p.id, "bole-buna");
    await handleUpdate(deps, msg("Abol Cafe"));
    expect(last()).toContain("live on your site");
    expect((await builder.store.latestVersion("alice", p.id))?.files["src/site.json"]).toContain('"en": "Abol Cafe"');
  });

  it("sends the AI's markdown as Telegram HTML, escaped, with no stray asterisks", async () => {
    await linked();
    const p = await builder.store.createProject("alice", { name: "Selam", locale: "en" });
    await builder.store.addVersion("alice", { projectId: p.id, summary: "v1", files: { "src/site.json": starter } });
    builder.llm = new ScriptedLLMProvider([{ content: [textBlock("I need:\n- **Your Telegram username**\n- <b>x</b> & *phone*")] }]);
    await handleUpdate(deps, msg("Add a Telegram link"));
    expect(last()).toBe("I need:\n\n• <b>Your Telegram username</b>\n• &#60;b&#62;x&#60;/b&#62; &#38; <i>phone</i>");
  });

  it("lets the owner pick a site and saves photos", async () => {
    await linked();
    await builder.store.createProject("alice", { name: "One", locale: "en" });
    const two = await builder.store.createProject("alice", { name: "<b>Two</b>", locale: "en" });
    await handleUpdate(deps, msg("/sites"));
    expect(last()).toContain("&lt;b&gt;Two&lt;/b&gt;");
    const listed = last().split("\n").findIndex((l) => l.includes("Two"));
    await handleUpdate(deps, msg(String(listed)));
    expect((await store.byUser("alice"))?.activeProjectId).toBe(two.id);
    client.files.set("f1", await sharp({ create: { width: 50, height: 40, channels: 3, background: "#fff" } }).jpeg().toBuffer());
    await handleUpdate(deps, msg("", { text: undefined, photo: [{ file_id: "f1", width: 50, height: 40 }] }));
    expect(last()).toContain("Photo saved as telegram-photo-");
    expect(await builder.assets!.list("alice", two.id)).toHaveLength(1);
  });

  it("asks for YES before a bigger change, then runs it and says what it used", async () => {
    const billing = new Billing(new MemoryBillingStore());
    deps.builder = {
      ...builder,
      sizer: new HeuristicSizer(),
      credits: {
        consume: (u, r, n, meta) => billing.consumeEdit(u, r, n, meta),
        refund: (u, r, n) => billing.refundEdit(u, r, n),
        left: (u) => billing.creditsLeft(u),
        pricing: async () => ({ sizeCredits: { small: 1, medium: 2, large: 4 }, capCentsPerCredit: 15, firstBuildCapCents: 75 }),
      },
    };
    await linked();
    const p = await builder.store.createProject("alice", { name: "Bole Buna", locale: "en" });
    await builder.store.addVersion("alice", { projectId: p.id, summary: "v1", files: { "src/site.json": starter } });
    await handleUpdate(deps, msg("Redesign the whole website"));
    expect(last()).toContain("uses 4 changes (you have 10). Reply YES");
    expect(await billing.creditsLeft("alice")).toBe(10);
    await handleUpdate(deps, msg("yes"));
    expect(last()).toContain("Used 4 changes · 6 left.");
    expect(await billing.creditsLeft("alice")).toBe(6);
    // A second "yes" has nothing waiting: it's an ordinary (small) message.
    expect((await store.byUser("alice"))?.pendingEdit).toBeNull();
    // Another message replaces a waiting one.
    await handleUpdate(deps, msg("Add three new pages for rooms, food and events"));
    expect((await store.byUser("alice"))?.pendingEdit?.size).toBe("large");
    await handleUpdate(deps, msg("Selam Cafe"));
    expect((await store.byUser("alice"))?.pendingEdit).toBeNull();
    expect(await billing.creditsLeft("alice")).toBe(5);
  });

  it("runs a waiting change only on an explicit yes, and a photo drops it", async () => {
    const billing = new Billing(new MemoryBillingStore());
    deps.builder = {
      ...builder,
      sizer: new HeuristicSizer(),
      credits: {
        consume: (u, r, n, meta) => billing.consumeEdit(u, r, n, meta),
        refund: (u, r, n) => billing.refundEdit(u, r, n),
        left: (u) => billing.creditsLeft(u),
        pricing: async () => ({ sizeCredits: { small: 1, medium: 2, large: 4 }, capCentsPerCredit: 15, firstBuildCapCents: 75 }),
      },
    };
    await linked();
    const p = await builder.store.createProject("alice", { name: "Bole Buna", locale: "en" });
    await builder.store.addVersion("alice", { projectId: p.id, summary: "v1", files: { "src/site.json": starter } });
    await handleUpdate(deps, msg("Redesign the whole website"));
    expect((await store.byUser("alice"))?.pendingEdit).toMatchObject({ size: "large", cost: 4 });
    // "ok" is an ordinary message: it replaces the waiting change instead of running it.
    await handleUpdate(deps, msg("ok"));
    expect((await store.byUser("alice"))?.pendingEdit).toBeNull();
    expect(await billing.creditsLeft("alice")).toBe(9);
    await handleUpdate(deps, msg("Redesign the whole website"));
    client.files.set("f2", await sharp({ create: { width: 40, height: 40, channels: 3, background: "#000" } }).jpeg().toBuffer());
    await handleUpdate(deps, msg("", { text: undefined, photo: [{ file_id: "f2", width: 40, height: 40 }] }));
    expect((await store.byUser("alice"))?.pendingEdit).toBeNull();
    await handleUpdate(deps, msg("Redesign the whole website"));
    await handleUpdate(deps, msg("  አዎ "));
    expect(await billing.creditsLeft("alice")).toBe(5);
  });

  it("disconnects with /stop", async () => {
    await linked();
    await handleUpdate(deps, msg("/stop"));
    expect(await store.byUser("alice")).toBeNull();
  });
});

describe("TelegramNotifier", () => {
  it("sends escaped answers with field labels in the owner's language", async () => {
    await linked("am");
    const projects = builder.store;
    const p = await projects.createProject("alice", { name: "Selam", locale: "am" });
    const form = extractForms(starter)[0]!;
    await new TelegramNotifier(store, client, projects).notify(
      { id: "s", siteId: "x", projectId: p.id, ownerId: "alice", formKey: "booking", kind: "booking", data: { name: "<script>x</script>", phone: "0911" }, lang: "am", readAt: null, status: "new", createdAt: new Date() },
      form,
    );
    expect(last()).toContain("አዲስ ቀጠሮ ከSelam");
    expect(last()).toContain("<b>ስምዎ:</b> &lt;script&gt;x&lt;/script&gt;");
  });
});

describe("/soldout", () => {
  async function live(json = starter) {
    await linked();
    const p = await builder.store.createProject("alice", { name: "Bole Buna", locale: "en" });
    await builder.store.addVersion("alice", { projectId: p.id, summary: "v1", files: { "src/site.json": json } });
    const changed: string[] = [];
    const availability = new MemoryAvailabilityStore();
    deps.availability = { store: availability, sites: publish.sites, projects: builder.store };
    deps.availabilityChanged = (id) => void changed.push(id);
    // Sold-out switches don't need the Business plan.
    deps.canEditByTelegram = async () => false;
    return { p, availability, changed };
  }

  it("asks to publish first, then lists the live site's items numbered", async () => {
    const { p } = await live();
    await handleUpdate(deps, msg("/soldout"));
    expect(last()).toContain("Publish your site first");
    await publishSite(publish, { id: "alice", verified: true }, p.id, "bole-buna");
    await handleUpdate(deps, msg("/soldout"));
    expect(last()).toContain("Bole Buna");
    expect(last()).toContain("stays until you switch it back");
    expect(last()).toContain("2. ✅ Macchiato, 50 Birr: available");
  });

  it("marks the numbered items sold out and puts them back with 'back' (sets, never flips)", async () => {
    const { p, availability, changed } = await live();
    await publishSite(publish, { id: "alice", verified: true }, p.id, "bole-buna");
    await handleUpdate(deps, msg("/soldout 2 4"));
    expect(last()).toContain("2. ❌ Macchiato, 50 Birr: sold out");
    expect(await availability.publicSoldOut(p.id)).toEqual(["macchiato", "firfir"]);
    expect(changed).toEqual([p.id]);
    // Sending the same numbers again keeps them sold out.
    await handleUpdate(deps, msg("/soldout 2"));
    expect(await availability.publicSoldOut(p.id)).toEqual(["macchiato", "firfir"]);
    await handleUpdate(deps, msg("/soldout back 2"));
    expect(last()).toContain("2. ✅ Macchiato, 50 Birr: available");
    expect(await availability.publicSoldOut(p.id)).toEqual(["firfir"]);
    await handleUpdate(deps, msg("/soldout 99"));
    expect(last()).toContain("There's no item 99");
    await handleUpdate(deps, msg("/soldout <b>"));
    expect(last()).toContain("&lt;b&gt;");
    expect(await availability.publicSoldOut(p.id)).toEqual(["firfir"]);
  });

  it("keeps every reply under Telegram's limit, with long names and many items", async () => {
    const site = JSON.parse(starter);
    const menu = site.pages.flatMap((pg: { sections: { type: string }[] }) => pg.sections).find((s: { type: string }) => s.type === "menu");
    menu.categories = [{ name: { en: "All" }, items: Array.from({ length: 80 }, (_, i) => ({ id: `item-${i}`, name: { en: `${"<&>".repeat(1300)}${i}` }, price: { amountMinor: 100, currency: "ETB" } })) }];
    const { p } = await live(JSON.stringify(site));
    await publishSite(publish, { id: "alice", verified: true }, p.id, "bole-buna");
    await handleUpdate(deps, msg("/soldout"));
    expect(last().length).toBeLessThan(4096);
    expect(last()).toMatch(/and \d+ more/);
    await handleUpdate(deps, msg(`/soldout ${Array.from({ length: 20 }, (_, i) => i + 1).join(" ")}`));
    expect(last().length).toBeLessThan(4096);
  });

  it("reports what was saved before a later item failed, and still updates the site", async () => {
    const { p, availability, changed } = await live();
    await publishSite(publish, { id: "alice", verified: true }, p.id, "bole-buna");
    const set = availability.set.bind(availability);
    availability.set = async (o, id, key, out) => (key === "firfir" ? "full" : set(o, id, key, out));
    await handleUpdate(deps, msg("/soldout 2 4"));
    expect(last()).toContain("Macchiato");
    expect(last()).toContain("Too many items");
    expect(await availability.publicSoldOut(p.id)).toEqual(["macchiato"]);
    expect(changed).toEqual([p.id]);
  });
});
