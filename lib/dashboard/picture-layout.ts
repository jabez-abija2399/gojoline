/**
 * Where everything goes on a share picture, worked out from the bottom up so nothing is ever cut:
 * the stack (name, tagline, QR card, address, badge) is centred inside the area status viewers
 * leave clear (WhatsApp and Telegram cover the top ~150 and bottom ~200 pixels of a story).
 */
export type PictureKind = "story" | "square";

export const PICTURE = {
  story: { W: 1080, H: 1920, top: 220, bottom: 1680, name: 112, tagline: 52, address: 56, maxQr: 620, minQr: 440, cardPad: 48, scanBand: 120, gap: 72 },
  square: { W: 1080, H: 1080, top: 64, bottom: 1016, name: 88, tagline: 42, address: 40, maxQr: 440, minQr: 300, cardPad: 32, scanBand: 84, gap: 36 },
} as const;

export interface PictureLayout {
  nameY: number;
  taglineY: number;
  cardY: number;
  qr: number;
  scanY: number;
  addressY: number;
  badgeY: number | null;
  /** The lowest pixel used. */
  end: number;
}

/** `null` when it can't fit even with the smallest QR code: drop the tagline, then a name line. */
export function pictureLayout(kind: PictureKind, lines: { name: number; tagline: number; badge: boolean }): PictureLayout | null {
  const p = PICTURE[kind];
  const name = lines.name * p.name * 1.12;
  const tagline = lines.tagline ? p.tagline * 0.6 + lines.tagline * p.tagline * 1.3 : 0;
  const badge = lines.badge ? 40 + 96 : 0;
  const fixed = name + tagline + p.gap + 2 * p.cardPad + p.scanBand + p.gap * 0.75 + p.address * 1.2 + badge;
  const room = p.bottom - p.top;
  const qr = Math.min(p.maxQr, room - fixed);
  if (qr < p.minQr) return null;
  const total = fixed + qr;
  let y = p.top + Math.max(0, (room - total) / 2);
  const nameY = y;
  y += name;
  const taglineY = y + (lines.tagline ? p.tagline * 0.6 : 0);
  y += tagline + p.gap;
  const cardY = y;
  const scanY = cardY + p.cardPad + qr + p.scanBand * 0.3;
  y = cardY + 2 * p.cardPad + qr + p.scanBand + p.gap * 0.75;
  const addressY = y;
  y += p.address * 1.2;
  const badgeY = lines.badge ? y + 40 : null;
  const end = lines.badge ? y + badge : y;
  return { nameY, taglineY, cardY, qr: Math.floor(qr), scanY, addressY, badgeY, end };
}
