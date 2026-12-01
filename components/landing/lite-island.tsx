import { getImageProps } from "next/image";
import type { Messages } from "@/lib/i18n";
import { LITE_DATA_ID, islandJson, type LiteData, type LitePic } from "@/lib/landing/lite/data";
import { siteAddress } from "./build-timeline";
import type { StageSite, StageText } from "./landing-stage";

type Size = { src: string; width: number; height: number };

/** A section picture's attributes, exactly as the hero's <Image> writes them (box-live-build.tsx). */
function pic(size: Size, sizes: string): LitePic {
  const { props } = getImageProps({ src: size.src, alt: "", width: size.width, height: size.height, sizes });
  return { src: props.src, srcSet: props.srcSet, sizes: props.sizes, width: size.width, height: size.height };
}

/** The hero's businesses for the script-light page's script (lib/landing/lite/client/stage.ts). */
export function liteData(sites: StageSite[], live: Messages["landing"]["live"], text: StageText): LiteData {
  return {
    sites: sites.map((s) => {
      const next = s.sections[0]?.d ?? s.shot;
      return {
        id: s.id,
        name: s.name,
        prompt: s.prompt,
        reply: live.reply.replace("{name}", s.name),
        address: siteAddress(s.id),
        figure: text.showcaseLabel.replace("{name}", s.name),
        picked: text.picked.replace("{name}", s.name),
        // The same early fetch as the React page's autoplay (landing-stage.tsx).
        prefetch: `/_next/image?url=${encodeURIComponent(next.src)}&w=640&q=75`,
        sections: s.sections.map((x) => ({ d: pic(x.d, "(min-width: 1280px) 640px, 50vw"), m: pic(x.m, "260px") })),
      };
    }),
  };
}

export function LiteIsland({ sites, live, text }: { sites: StageSite[]; live: Messages["landing"]["live"]; text: StageText }) {
  return <script type="application/json" id={LITE_DATA_ID} dangerouslySetInnerHTML={{ __html: islandJson(liteData(sites, live, text)) }} />;
}
