import { describe, expect, it } from "vitest";
import { siteSchema, themeWarnings } from "@/templates/site/src/lib/schema";
import { presetSiteJson } from "./presets";
import { applyLook, LOOK_IDS, LOOKS, lookTheme } from "./looks";

describe("looks", () => {
  it("covers every style, each from a starter that uses it, with readable colours", () => {
    expect(LOOK_IDS).toHaveLength(22);
    for (const id of LOOK_IDS) {
      const theme = lookTheme(id);
      expect(theme.style ?? "warm", `${id} from ${LOOKS[id]}`).toBe(id);
      expect(themeWarnings(theme), id).toEqual([]);
    }
  });

  it("changes only the theme, and the site stays valid", () => {
    const cafe = presetSiteJson("cafe");
    const r = applyLook(cafe, "noir", false);
    expect(r.ok).toBe(true);
    const before = JSON.parse(cafe);
    const after = JSON.parse(r.ok ? r.siteJson : "{}");
    expect(after.theme.style).toBe("noir");
    expect({ ...after, theme: null }).toEqual({ ...before, theme: null });
    expect(siteSchema.safeParse(after).success).toBe(true);
  });

  it("keeps the owner's colours when they read well, else uses the look's", () => {
    const cafe = presetSiteJson("cafe");
    const mine = JSON.parse(cafe).theme;
    const kept = applyLook(cafe, "clean", true);
    expect(kept.ok && kept.ownColours).toBe(true);
    expect(kept.ok && JSON.parse(kept.siteJson).theme.primary).toBe(mine.primary);
    // A pale primary can't be small text on the museum look's white walls.
    const pale = JSON.stringify({ ...JSON.parse(cafe), theme: { ...mine, primary: "#F2E6C9" } });
    const swapped = applyLook(pale, "museum", true);
    expect(swapped.ok && swapped.ownColours).toBe(false);
    expect(swapped.ok && JSON.parse(swapped.siteJson).theme.primary).toBe(lookTheme("museum").primary);
  });

  it("keeps the site's signature detail: it is the site's, not the look's", () => {
    const cafe = JSON.parse(presetSiteJson("cafe"));
    const withBand = JSON.stringify({ ...cafe, theme: { ...cafe.theme, signature: "mesob" } });
    const r = applyLook(withBand, "clean", false);
    expect(r.ok && JSON.parse(r.siteJson).theme.signature).toBe("mesob");
    const plain = applyLook(presetSiteJson("cafe"), "clean", false);
    expect(plain.ok && JSON.parse(plain.siteJson).theme).not.toHaveProperty("signature");
  });

  it("refuses a site it can't read", () => {
    expect(applyLook("{oops", "warm", false)).toEqual({ ok: false, error: "invalid_site" });
  });
});
