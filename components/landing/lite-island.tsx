import { LITE_DATA_ID, islandJson, type LiteData } from "@/lib/landing/lite/data";
import type { HeroSite, HeroText } from "./hero-start";

/** The hero's businesses for the script-light page's script (lib/landing/lite/client/stage.ts). */
export function liteData(sites: HeroSite[], text: HeroText): LiteData {
  return {
    sites: sites.map((s) => ({
      id: s.id,
      prompt: s.prompt,
      figure: text.mockLabel.replace("{name}", s.name),
      picked: text.picked.replace("{name}", s.name),
      kept: text.pickedKept.replace("{name}", s.name),
    })),
    setShown: text.setShown,
  };
}

export function LiteIsland({ sites, text }: { sites: HeroSite[]; text: HeroText }) {
  return <script type="application/json" id={LITE_DATA_ID} dangerouslySetInnerHTML={{ __html: islandJson(liteData(sites, text)) }} />;
}
