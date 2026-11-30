import { describe, expect, it } from "vitest";
import { PICTURE, pictureLayout } from "./picture-layout";

describe("share picture layout", () => {
  for (const kind of ["story", "square"] as const) {
    it(`${kind}: everything stays inside the clear area, with a QR code that still scans`, () => {
      const p = PICTURE[kind];
      for (const lines of [
        { name: 1, tagline: 0, badge: false },
        { name: 2, tagline: 2, badge: kind === "story" },
        { name: 1, tagline: 1, badge: false },
      ]) {
        const l = pictureLayout(kind, lines);
        expect(l, JSON.stringify(lines)).not.toBeNull();
        expect(l!.nameY).toBeGreaterThanOrEqual(p.top);
        expect(l!.end).toBeLessThanOrEqual(p.bottom);
        expect(l!.end).toBeLessThanOrEqual(p.H - 48);
        expect(l!.qr).toBeGreaterThanOrEqual(p.minQr);
        expect(l!.cardY).toBeGreaterThan(l!.taglineY);
        expect(l!.addressY).toBeGreaterThan(l!.scanY);
      }
    });
  }

  it("a short stack is centred, not stuck to the top", () => {
    const l = pictureLayout("story", { name: 1, tagline: 0, badge: false })!;
    const p = PICTURE.story;
    expect(Math.abs(l.nameY - p.top - (p.bottom - l.end))).toBeLessThan(2);
  });

  it("says when even the smallest QR code doesn't fit", () => {
    expect(pictureLayout("square", { name: 6, tagline: 6, badge: true })).toBeNull();
  });
});
