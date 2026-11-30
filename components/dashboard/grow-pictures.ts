import { encode } from "uqr";
import { PICTURE, pictureLayout, type PictureKind } from "@/lib/dashboard/picture-layout";
import { posterName, qrTarget } from "@/lib/dashboard/share";
import { readableOn } from "@/templates/site/src/lib/color";

/** A picture to post: the site's own colours, its name and tagline, a QR code and the address. */
export interface PictureInput {
  name: string;
  tagline: string;
  href: string;
  text: string;
  colours: { primary: string; background: string; text: string };
  scan: string;
  /** "Order on Telegram", when the site takes orders. */
  badge?: string;
}

const ETHIOPIC = /[ሀ-፿]/;

/** The app's own faces, Ge'ez included, whatever page the owner is on. */
async function fonts(sample: string): Promise<string> {
  const css = getComputedStyle(document.documentElement);
  const v = (name: string) => css.getPropertyValue(name).trim();
  const family = [v("--font-inter"), v("--font-ethiopic"), "system-ui", "sans-serif"].filter(Boolean).join(", ");
  try {
    await Promise.all([document.fonts?.load(`700 64px ${family}`, sample), document.fonts?.ready]);
  } catch {
    // The system font still draws it.
  }
  return family;
}

/** 1080×1920 for WhatsApp and Telegram status, 1080×1080 for Instagram and Facebook posts. */
export async function downloadPicture(kind: PictureKind, p: PictureInput): Promise<void> {
  const P = PICTURE[kind];
  const { W, H } = P;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const g = c.getContext("2d");
  if (!g) throw new Error("no canvas");
  const family = await fonts(`${p.name} ${p.tagline}${ETHIOPIC.test(p.name + p.tagline) ? "" : " ሀ"}`);
  const ink = readableOn(p.colours.primary);
  const pad = 96;
  const maxW = W - pad * 2;

  /** Words wrapped to the width at a size, shrinking the size until it fits in `max` lines. */
  const wrap = (text: string, weight: number, size: number, max: number) => {
    let s = size;
    for (;;) {
      g.font = `${weight} ${s}px ${family}`;
      const out: string[] = [];
      let cur = "";
      for (const word of text.split(/\s+/).filter(Boolean)) {
        const next = cur ? `${cur} ${word}` : word;
        if (!cur || g.measureText(next).width <= maxW) cur = next;
        else {
          out.push(cur);
          cur = word;
        }
      }
      if (cur) out.push(cur);
      if (out.length <= max || s <= size * 0.6) return { lines: out.slice(0, max), size: s };
      s -= 4;
    }
  };

  // Try the full stack first; when it can't fit with a QR code that still scans, drop the tagline,
  // then keep the name to one line.
  const badge = kind === "story" && Boolean(p.badge);
  let name = wrap(p.name, 700, P.name, 2);
  let tagline = p.tagline ? wrap(p.tagline, 500, P.tagline, 2) : { lines: [] as string[], size: P.tagline };
  let layout = pictureLayout(kind, { name: name.lines.length, tagline: tagline.lines.length, badge });
  if (!layout) {
    tagline = { lines: [], size: P.tagline };
    layout = pictureLayout(kind, { name: name.lines.length, tagline: 0, badge });
  }
  if (!layout) {
    name = wrap(p.name, 700, P.name, 1);
    layout = pictureLayout(kind, { name: 1, tagline: 0, badge: false })!;
  }
  const at = layout;

  // The site's colour, with a soft circle kept in the top corner, away from the words.
  g.fillStyle = p.colours.primary;
  g.fillRect(0, 0, W, H);
  g.globalAlpha = 0.1;
  g.fillStyle = ink;
  g.beginPath();
  g.arc(W * 1.02, -W * 0.06, W * 0.34, 0, Math.PI * 2);
  g.fill();
  g.globalAlpha = 1;

  g.textAlign = "center";
  g.textBaseline = "top";
  g.fillStyle = ink;
  g.font = `700 ${name.size}px ${family}`;
  name.lines.forEach((l, i) => g.fillText(l, W / 2, at.nameY + i * name.size * 1.12));
  g.font = `500 ${tagline.size}px ${family}`;
  tagline.lines.forEach((l, i) => g.fillText(l, W / 2, at.taglineY + i * tagline.size * 1.3));

  // The QR code on a white card: it only scans as dark on light.
  const matrix = encode(qrTarget(p.href), { ecc: "M", border: 2 }).data;
  const n = matrix.length;
  const cell = Math.floor(at.qr / n);
  const size = cell * n;
  const x0 = Math.round((W - size) / 2);
  const y0 = Math.round(at.cardY + P.cardPad + (at.qr - size) / 2);
  g.fillStyle = "#FFFFFF";
  roundRect(g, x0 - P.cardPad, at.cardY, size + P.cardPad * 2, at.qr + P.cardPad * 2 + P.scanBand, 40);
  g.fill();
  g.fillStyle = "#121212";
  matrix.forEach((row, yy) => row.forEach((on, xx) => on && g.fillRect(x0 + xx * cell, y0 + yy * cell, cell, cell)));
  g.font = `600 ${Math.round(P.address * 0.72)}px ${family}`;
  g.fillText(p.scan, W / 2, at.scanY, size);

  // The address in full: the type shrinks to fit rather than cutting it.
  g.fillStyle = ink;
  let s = P.address;
  do g.font = `700 ${s}px ${family}`;
  while (g.measureText(p.text).width > maxW && (s -= 2) > 22);
  g.fillText(p.text, W / 2, at.addressY, W - 48);

  if (badge && at.badgeY !== null && p.badge) {
    g.font = `600 44px ${family}`;
    const w = Math.min(maxW, g.measureText(p.badge).width + 96);
    roundRect(g, (W - w) / 2, at.badgeY, w, 96, 48);
    g.fill();
    g.fillStyle = p.colours.primary;
    g.fillText(p.badge, W / 2, at.badgeY + 26, w - 48);
  }

  const blob = await new Promise<Blob | null>((r) => c.toBlob(r, "image/png"));
  if (!blob) throw new Error("no picture");
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = posterName(p.name).replace(/-qr\.png$/, `-${kind}.png`);
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

function roundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}
