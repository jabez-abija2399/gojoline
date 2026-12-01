import { describe, expect, it } from "vitest";
import { makeUser, testDb } from "@/test/db";
import { user } from "@/lib/db/schema";
import { eq } from "drizzle-orm";
import { customSectionsAllowed } from "./gate";
import { customSectionPilot } from "./pilot";

/** Env for a test (only the names the gate reads). */
const env = (e: Record<string, string>) => e as unknown as NodeJS.ProcessEnv;

const owner = { id: "u1", email: "selam@example.com", phone: null, emailVerified: true, phoneVerified: false };

describe("custom sections pilot gate", () => {
  it("is off by default", () => {
    expect(customSectionsAllowed(owner, env({}))).toBe(false);
    expect(customSectionsAllowed(null, env({ CUSTOM_SECTIONS_USERS: "u1" }))).toBe(false);
  });

  it("is on for admins and the allowlist (ids, or verified emails)", () => {
    expect(customSectionsAllowed(owner, env({ ADMIN_EMAILS: "selam@example.com" }))).toBe(true);
    expect(customSectionsAllowed(owner, env({ CUSTOM_SECTIONS_USERS: "x, U1" }))).toBe(true);
    expect(customSectionsAllowed(owner, env({ CUSTOM_SECTIONS_USERS: "Selam@Example.com" }))).toBe(true);
    expect(customSectionsAllowed({ ...owner, emailVerified: false }, env({ CUSTOM_SECTIONS_USERS: "selam@example.com" }))).toBe(false);
  });

  it("CUSTOM_SECTIONS=off turns it off for everyone", () => {
    expect(customSectionsAllowed(owner, env({ CUSTOM_SECTIONS: "off", ADMIN_EMAILS: "selam@example.com", CUSTOM_SECTIONS_USERS: "u1" }))).toBe(false);
  });

  it("reads the owner from the database", async () => {
    const db = await testDb();
    await makeUser(db, "u1");
    const pilot = customSectionPilot(env({ CUSTOM_SECTIONS_USERS: "u1@example.com" }), db);
    expect(await pilot.enabled("u1")).toBe(false);
    await db.update(user).set({ emailVerified: true }).where(eq(user.id, "u1"));
    expect(await pilot.enabled("u1")).toBe(true);
    expect(await pilot.enabled("nobody")).toBe(false);
  }, 30_000);

  it("without a database counts user ids only", async () => {
    expect(await customSectionPilot(env({ CUSTOM_SECTIONS_USERS: "u1" }), null).enabled("u1")).toBe(true);
    expect(await customSectionPilot(env({}), null).enabled("u1")).toBe(false);
  });
});
