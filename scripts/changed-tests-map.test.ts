import { readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { AREAS, areaOf, specsFor } from "./changed-tests-map.mjs";

const specs = readdirSync("e2e").filter((f) => f.endsWith(".spec.ts")).map((f) => f.replace(/\.spec\.ts$/, ""));

describe("changed tests", () => {
  it("finds the area of a path", () => {
    expect(areaOf("lib/telegram/build-ended.ts")).toBe("telegram");
    expect(areaOf("components/builder/chat-panel.tsx")).toBe("builder");
    expect(areaOf("app/[lang]/dashboard/[id]/page.tsx")).toBe("dashboard");
    expect(areaOf("app/api/projects/[id]/messages/route.ts")).toBe("projects");
    expect(areaOf("templates/site/src/sections/Hero.tsx")).toBe("site");
    expect(areaOf("lib/i18n/messages/dashboard-en.ts")).toBe("dashboard");
    expect(areaOf("README.md")).toBeNull();
  });

  it("runs the specs that cover a change, not all of them", () => {
    expect(specsFor(["components/builder/build-timeline.tsx"], specs)).toEqual(["build-progress", "builder", "builder-js", "cost-hint", "first-build-preview", "live-moment", "live-state"]);
    expect(specsFor(["lib/telegram/messages.ts"], specs)).toEqual(["admin-telegram", "build-progress", "telegram"]);
    expect(specsFor(["templates/site/src/sections/Hero.tsx", "lib/site-info/business.ts"], specs)).toContain("site-dashboard");
    expect(specsFor(["docs/ROADMAP.md"], specs)).toEqual([]);
  });

  it("runs a changed spec, and the specs using a changed helper", () => {
    expect(specsFor(["e2e/pricing.spec.ts"], specs)).toEqual(["pricing"]);
    expect(specsFor(["e2e/published-site.ts"], specs, { "e2e/published-site.ts": ["orders", "bookings"] })).toEqual(["bookings", "orders"]);
  });

  it("runs everything for changes that touch every page", () => {
    for (const p of ["package.json", "app/[lang]/layout.tsx", "lib/db/schema.ts", "next.config.ts", "lib/i18n/index.ts"]) expect(specsFor([p], specs)).toBe("all");
  });

  it("only names specs that exist", () => {
    const named = new Set(Object.values(AREAS).flat());
    expect([...named].filter((s) => !specs.includes(s))).toEqual([]);
  });
});
