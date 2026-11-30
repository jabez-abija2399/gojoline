// Type only: erased at build, so this file stays safe for the browser.
import type { PresetId } from "./presets";

/**
 * The looks an owner can switch to in one tap, without the AI: each is the full theme (style,
 * fonts, corners and colours, checked for contrast) of the starter that was designed for it.
 */
export const LOOKS = {
  warm: "cafe",
  clean: "clinic",
  bold: "ngo",
  editorial: "hotel",
  calm: "pharmacy",
  organic: "bakery",
  bento: "garage",
  swiss: "construction",
  brutal: "training",
  kinetic: "gym",
  luxe: "fashion",
  monochrome: "boutique",
  cinematic: "studio",
  noir: "dining",
  grand: "resort",
  estate: "estate",
  voyage: "voyage",
  museum: "exhibit",
  drafting: "architect",
  precise: "software",
  avant: "agency",
  folio: "folio",
} as const satisfies Record<string, PresetId>;

export type LookId = keyof typeof LOOKS;
export const LOOK_IDS = Object.keys(LOOKS) as LookId[];

