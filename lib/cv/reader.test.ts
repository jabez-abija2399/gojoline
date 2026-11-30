import { describe, expect, it } from "vitest";
import { ScriptedLLMProvider as FakeLLMProvider } from "@/lib/providers/llm/fake";
import { MemoryUsageLogger } from "@/lib/providers/llm/usage-log";
import { LLMCvReader, looksLikePdf, MAX_NOTES, SampleCvReader } from "./reader";

const pdf = Buffer.from("%PDF-1.7\n...");
const ctx = { userId: "u1", projectId: "p1" };

describe("CV reader", () => {
  it("knows a PDF by its first bytes", () => {
    expect(looksLikePdf(pdf)).toBe(true);
    expect(looksLikePdf(Buffer.from("<html>"))).toBe(false);
  });

  it("refuses files that aren't PDFs before calling the model", async () => {
    expect(await new SampleCvReader().read(Buffer.from("hello"))).toEqual({ ok: false, reason: "unreadable" });
  });
});

describe("LLMCvReader", () => {
  it("returns the notes, capped, and logs the cost as cv", async () => {
    const llm = new FakeLLMProvider([{ content: [{ type: "text", text: `Name: Hana\n${"x".repeat(5000)}`, citations: null }] }]);
    const usage = new MemoryUsageLogger();
    const r = await new LLMCvReader(llm, usage).read(pdf, ctx);
    expect(r.ok && r.notes.startsWith("Name: Hana")).toBe(true);
    expect(r.ok && r.notes.length).toBe(MAX_NOTES);
    expect(usage.records.map((x) => x.purpose)).toEqual(["cv"]);
  });

  it("says when the document is not a CV", async () => {
    const llm = new FakeLLMProvider([{ content: [{ type: "text", text: "NOT_A_CV", citations: null }] }]);
    expect(await new LLMCvReader(llm, new MemoryUsageLogger()).read(pdf, ctx)).toEqual({ ok: false, reason: "not_cv" });
  });
});

describe("CV limits and links", () => {
  it("counts pages, not the page tree", async () => {
    const { pdfPages } = await import("./reader");
    expect(pdfPages(Buffer.from("%PDF-1.4 << /Type /Pages /Count 2 >> << /Type /Page >> << /Type/Page >>"))).toBe(2);
  });

  it("refuses a long PDF before calling the model", async () => {
    const llm = new FakeLLMProvider([]);
    const many = Buffer.from(`%PDF-1.4 ${"<< /Type /Page >> ".repeat(9)}`);
    expect(await new LLMCvReader(llm, new MemoryUsageLogger()).read(many, ctx)).toEqual({ ok: false, reason: "too_long" });
    expect(llm.requests).toHaveLength(0);
  });

  it("keeps the person's own profiles and drops other links", async () => {
    const { keepOwnLinks } = await import("./reader");
    const out = keepOwnLinks("Contact: abebe@example.com, github.com/abebe, https://www.linkedin.com/in/abebe\nSee http://evil.example/x and win.com\nSkills: Node.js, Next.js");
    expect(out).toContain("abebe@example.com");
    expect(out).toContain("github.com/abebe");
    expect(out).toContain("https://www.linkedin.com/in/abebe");
    expect(out).not.toContain("evil.example");
    expect(out).not.toContain("win.com");
    expect(out).toContain("Node.js, Next.js");
  });
});
