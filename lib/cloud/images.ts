import "server-only";
import sharp from "sharp";

export const MAX_UPLOAD_BYTES = 8 * 1024 * 1024;
const MAX_SIDE = 1600;

export type ImageResult =
  | { ok: true; data: Buffer; width: number; height: number; mime: "image/webp" }
  | { ok: false; error: "too_large" | "not_image" };

/**
 * Re-encodes an uploaded photo: decodes it (only real JPEG/PNG/WebP/AVIF/HEIF/GIF), fixes
 * rotation, resizes to at most 1600 px, strips metadata (GPS etc.) and saves WebP.
 * Anything that isn't a real image is refused; nothing uploaded is served as-is.
 */
export async function processImage(input: Buffer): Promise<ImageResult> {
  if (input.length > MAX_UPLOAD_BYTES) return { ok: false, error: "too_large" };
  try {
    const meta = await sharp(input, { limitInputPixels: 40_000_000 }).metadata();
    if (!meta.format || !["jpeg", "png", "webp", "avif", "heif", "gif"].includes(meta.format)) return { ok: false, error: "not_image" };
    const { data, info } = await sharp(input, { limitInputPixels: 40_000_000, animated: false })
      .rotate()
      .resize({ width: MAX_SIDE, height: MAX_SIDE, fit: "inside", withoutEnlargement: true })
      .webp({ quality: 78 })
      .toBuffer({ resolveWithObject: true });
    return { ok: true, data, width: info.width, height: info.height, mime: "image/webp" };
  } catch {
    return { ok: false, error: "not_image" };
  }
}

/**
 * The most a phone downloads for the first photo of a page (docs/QUALITY.md). A phone takes an
 * owner photo's 800 px copy at most, so that copy is kept under it.
 */
export const HERO_PHOTO_BYTES = 100 * 1024;

export interface PhotoSizes {
  w480: Buffer;
  w800: Buffer;
}

/**
 * The smaller copies of an owner photo that phones download instead of the 1600 px one: 480 and
 * 800 px wide (never wider than the photo). The 800 px copy steps down in quality until it fits
 * HERO_PHOTO_BYTES; it stays 800 px wide (its `800w` in the site's srcset is true, so a tablet
 * never gets a smaller picture stretched). Made from our own re-encoded WebP, never from the uploaded bytes.
 */
export async function photoSizes(data: Buffer): Promise<PhotoSizes> {
  const at = (width: number, quality: number) => sharp(data, { limitInputPixels: 4_000_000 }).resize({ width, withoutEnlargement: true }).webp({ quality }).toBuffer();
  const [w480, first] = await Promise.all([at(480, 75), at(800, 75)]);
  let w800 = first;
  for (const quality of [65, 55, 45, 35, 25]) {
    if (w800.length <= HERO_PHOTO_BYTES) break;
    w800 = await at(800, quality);
  }
  return { w480, w800 };
}

/** The file name of a photo's smaller copy: `front.webp` → `front.w480.webp` (an upload's name never has a dot before .webp). */
export const sizedName = (name: string, width: 480 | 800) => name.replace(/\.webp$/, `.w${width}.webp`);

/** Safe file name from the upload's name: lowercase, dashes, .webp. */
export function assetName(original: string, taken: (name: string) => boolean): string {
  const base =
    original
      .replace(/\.[a-z0-9]{1,5}$/i, "")
      .normalize("NFKD")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40) || "photo";
  let name = `${base}.webp`;
  for (let i = 2; taken(name); i++) name = `${base}-${i}.webp`;
  return name;
}
