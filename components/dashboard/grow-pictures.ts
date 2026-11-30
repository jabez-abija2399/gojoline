import { encode } from "uqr";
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

/** 1080×1920 for WhatsApp and Telegram status, 1080×1080 for Instagram and Facebook posts. */
export async function downloadPicture(kind: "story" | "square", p: PictureInput): Promise<void> {
  const W = 1080;
  const H = kind === "story" ? 1920 : 1080;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const g = c.getContext("2d");
  if (!g) throw new Error("no canvas");
  await document.fonts?.ready;
  const font = getComputedStyle(document.body).fontFamily;
  const ink = readableOn(p.colours.primary);

  // The site's colour, with a soft lighter circle for depth.
  g.fillStyle = p.colours.primary;
  g.fillRect(0, 0, W, H);
  g.globalAlpha = 0.12;
  g.fillStyle = ink;
  g.beginPath();
  g.arc(W * 0.9, H * 0.08, W * 0.45, 0, Math.PI * 2);
  g.fill();
  g.globalAlpha = 1;

  const pad = 96;
  g.textAlign = "center";
  g.fillStyle = ink;
  /** Fits a line to the width, shrinking the type; wraps once into two lines when it must. */
  const lines = (text: string, weight: number, size: number, y: number, gap: number, maxLines = 2) => {
    let s = size;
    const words = text.split(/\s+/);
    for (;;) {
      g.font = `${weight} ${s}px ${font}`;
      const out: string[] = [];
      let cur = "";
      for (const w of words) {
        const next = cur ? `${cur} ${w}` : w;
        if (g.measureText(next).width <= W - pad * 2 || !cur) cur = next;
        else {
          out.push(cur);
          cur = w;
        }
      }
      out.push(cur);
      if (out.length <= maxLines || s <= 28) {
        out.slice(0, maxLines).forEach((l, i) => g.fillText(l, W / 2, y + i * s * gap));
        return y + Math.min(out.length, maxLines) * s * gap;
      }
      s -= 4;
    }
  };

  const story = kind === "story";
  let y = story ? 300 : 170;
  y = lines(p.name, 700, story ? 112 : 92, y, 1.12);
  if (p.tagline) y = lines(p.tagline, 500, story ? 52 : 44, y + (story ? 30 : 16), 1.3);

  // The QR code on a white card (it only scans as dark on light).
  const matrix = encode(qrTarget(p.href), { ecc: "M", border: 2 }).data;
  const n = matrix.length;
  const box = story ? 620 : 440;
  const cell = Math.floor(box / n);
  const size = cell * n;
  const cardPad = story ? 48 : 36;
  const x0 = Math.round((W - size) / 2);
  const y0 = Math.round(story ? Math.max(y + 90, 820) : Math.max(y + 50, 470));
  g.fillStyle = "#FFFFFF";
  roundRect(g, x0 - cardPad, y0 - cardPad, size + cardPad * 2, size + cardPad * 2 + (story ? 120 : 90), 40);
  g.fill();
  g.fillStyle = "#121212";
  matrix.forEach((row, yy) => row.forEach((on, xx) => on && g.fillRect(x0 + xx * cell, y0 + yy * cell, cell, cell)));
  g.font = `600 ${story ? 40 : 32}px ${font}`;
  g.fillText(fit(g, p.scan, size), W / 2, y0 + size + (story ? 78 : 60));

  // The address, then "Order on Telegram" when the site takes orders.
  g.fillStyle = ink;
  const after = y0 + size + cardPad + (story ? 120 : 90);
  // The address in full: the type shrinks to fit rather than cutting it.
  let addressSize = story ? 56 : 44;
  do g.font = `700 ${addressSize}px ${font}`;
  while (g.measureText(p.text).width > W - pad * 2 && (addressSize -= 2) > 22);
  g.fillText(fit(g, p.text, W - pad), W / 2, after + (story ? 120 : 80));
  if (p.badge && story) {
    g.font = `600 44px ${font}`;
    const label = p.badge;
    const w = g.measureText(label).width + 96;
    g.fillStyle = ink;
    roundRect(g, (W - w) / 2, after + 200, w, 96, 48);
    g.fill();
    g.fillStyle = p.colours.primary;
    g.fillText(label, W / 2, after + 262);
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

function fit(g: CanvasRenderingContext2D, text: string, width: number): string {
  if (g.measureText(text).width <= width) return text;
  let t = text;
  while (t.length > 4 && g.measureText(`${t}…`).width > width) t = t.slice(0, -1);
  return `${t}…`;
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
