import { readFileSync } from "node:fs";
import { eq } from "drizzle-orm";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { projectAssets } from "@/lib/db/schema";
import { DbProjectStore } from "@/lib/projects/db-store";
import { makeUser, testDb } from "@/test/db";
import { DbAssetStore, MemoryAssetStore } from "./assets";
import { assetName, HERO_PHOTO_BYTES, photoSizes, processImage, sizedName } from "./images";

async function jpeg(width: number, height: number) {
  return sharp({ create: { width, height, channels: 3, background: "#8A4B24" } }).withMetadata({ exif: { IFD0: { Copyright: "secret-gps" } } }).jpeg().toBuffer();
}

describe("processImage", () => {
  it("re-encodes to WebP, shrinks big photos and drops metadata", async () => {
    const r = await processImage(await jpeg(3200, 2000));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect([r.width, r.height]).toEqual([1600, 1000]);
    const meta = await sharp(r.data).metadata();
    expect(meta.format).toBe("webp");
    expect(meta.exif).toBeUndefined();
  });
  it("refuses things that aren't images", async () => {
    expect(await processImage(Buffer.from("<svg onload=alert(1)>"))).toEqual({ ok: false, error: "not_image" });
    expect(await processImage(Buffer.from("%PDF-1.4"))).toEqual({ ok: false, error: "not_image" });
    expect(await processImage(Buffer.alloc(9 * 1024 * 1024))).toEqual({ ok: false, error: "too_large" });
  });
  it("makes safe unique names", () => {
    const taken = new Set(["coffee-cup.webp"]);
    expect(assetName("Coffee Cup!.JPG", (n) => taken.has(n))).toBe("coffee-cup-2.webp");
    expect(assetName("../../etc/passwd", () => false)).toBe("etc-passwd.webp");
    expect(assetName("ቡና.png", () => false)).toBe("photo.webp");
  });
});

describe("phone copies of an owner photo", () => {
  const width = async (b: Buffer) => (await sharp(b).metadata()).width;
  // Real photos from the library, re-encoded as an upload is: the most detailed ones are the heaviest.
  const upload = async (file: string) => {
    const r = await processImage(readFileSync(`templates/site/public/stock/${file}`));
    if (!r.ok) throw new Error(file);
    return r.data;
  };

  it("are 480 and 800 px wide, and the 800 px one stays within the hero budget even for the busiest photo", async () => {
    for (const file of ["construction-hero-site-mixer-steel-columns-1600.webp", "shop-hero-woven-baskets-wall-1600.webp"]) {
      const data = await upload(file);
      expect(data.length).toBeGreaterThan(HERO_PHOTO_BYTES); // what phones downloaded before
      const s = await photoSizes(data);
      expect([await width(s.w480), await width(s.w800)]).toEqual([480, 800]);
      expect(s.w800.length).toBeLessThanOrEqual(HERO_PHOTO_BYTES);
      expect(s.w480.length).toBeLessThan(s.w800.length);
    }
  }, 30_000);
  it("step down in quality, never in width, until they fit, even for a photo that is all detail", async () => {
    const noise = await sharp({ create: { width: 1600, height: 1200, channels: 3, background: "#000", noise: { type: "gaussian", mean: 128, sigma: 60 } } }).webp({ quality: 78 }).toBuffer();
    const { w800 } = await photoSizes(noise);
    expect(w800.length).toBeLessThanOrEqual(HERO_PHOTO_BYTES);
    expect(await width(w800)).toBe(800);
  }, 30_000);
  it("are never made bigger than the photo", async () => {
    const r = await processImage(await jpeg(300, 200));
    if (!r.ok) throw new Error("image");
    const s = await photoSizes(r.data);
    expect([await width(s.w480), await width(s.w800)]).toEqual([300, 300]);
  });
  it("sit next to the photo, under a name an upload can't take", () => {
    expect(sizedName("front-door-2.webp", 480)).toBe("front-door-2.w480.webp");
    expect(assetName("front-door-2.w480.jpg", () => false)).toBe("front-door-2-w480.webp");
  });
  it("go into the site with each photo; when they can't be made, the photo stands in for them", async () => {
    const store = new MemoryAssetStore();
    const real = await upload("hotel-hero-infinity-pool-hills-1600.webp");
    await store.add("alice", "p", { name: "pool.webp", mime: "image/webp", width: 1600, height: 1067, data: real });
    await store.add("alice", "p", { name: "odd.webp", mime: "image/webp", width: 10, height: 10, data: Buffer.from("not a picture") });
    const files = await store.files("alice", "p");
    expect(files.map((f) => f.path)).toEqual(["public/images/pool.webp", "public/images/pool.w480.webp", "public/images/pool.w800.webp", "public/images/odd.webp", "public/images/odd.w480.webp", "public/images/odd.w800.webp"]);
    expect(await width(files[2]!.data)).toBe(800);
    expect(files.slice(3).every((f) => f.data.toString() === "not a picture")).toBe(true);
    expect(await store.files("bob", "p")).toEqual([]);
  }, 30_000);
});

describe("DbAssetStore", () => {
  it("keeps photos per owner and project", async () => {
    const db = await testDb();
    await makeUser(db, "alice");
    const p = await new DbProjectStore(db).createProject("alice", { name: "", locale: "en" });
    const assets = new DbAssetStore(db);
    const img = await processImage(await jpeg(100, 80));
    if (!img.ok) throw new Error("image");
    await assets.add("alice", p.id, { name: "a.webp", mime: img.mime, width: img.width, height: img.height, data: img.data });
    expect((await assets.list("alice", p.id)).map((a) => a.name)).toEqual(["a.webp"]);
    expect(await assets.list("bob", p.id)).toEqual([]);
    expect(await assets.get("bob", p.id, "a.webp")).toBeNull();
    expect((await assets.files("alice", p.id)).map((f) => f.path)).toEqual(["public/images/a.webp", "public/images/a.w480.webp", "public/images/a.w800.webp"]);
    expect(await assets.files("bob", p.id)).toEqual([]);
    await assets.remove("bob", p.id, "a.webp");
    expect(await assets.list("alice", p.id)).toHaveLength(1);
  }, 30_000);
  it("makes the phone copies of a photo stored before they existed, once", async () => {
    const db = await testDb();
    await makeUser(db, "alice");
    const p = await new DbProjectStore(db).createProject("alice", { name: "", locale: "en" });
    const assets = new DbAssetStore(db);
    const img = await processImage(await jpeg(1200, 900));
    if (!img.ok) throw new Error("image");
    await assets.add("alice", p.id, { name: "old.webp", mime: img.mime, width: img.width, height: img.height, data: img.data });
    await db.update(projectAssets).set({ data480: null, data800: null }).where(eq(projectAssets.name, "old.webp"));
    const files = await assets.files("alice", p.id);
    expect((await sharp(files[1]!.data).metadata()).width).toBe(480);
    const [row] = await db.select({ data480: projectAssets.data480, data800: projectAssets.data800 }).from(projectAssets).where(eq(projectAssets.name, "old.webp"));
    expect(Buffer.from(row!.data480!).equals(Buffer.from(files[1]!.data))).toBe(true);
    expect(Buffer.from(row!.data800!).equals(Buffer.from(files[2]!.data))).toBe(true);
    // Not counted against the owner's storage.
    expect(await assets.totalBytes("alice")).toBe(img.data.length);
  }, 30_000);
});
