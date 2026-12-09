import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { GuideVideo } from "@/components/guide/guide-video";
import type { Messages } from "@/lib/i18n";
import { format } from "@/lib/i18n/format";
import type { Locale } from "@/lib/i18n/config";
import { POSTER_FILE, VIDEO_FILE, trackSrc } from "@/lib/guide/sections";
import { VIDEO_BYTES } from "@/lib/guide/video";

/**
 * The guide video, at the end of "How it works" (on ink), for visitors who'd like to see it
 * working before signing up. A poster until played: nothing else downloads.
 */
export function Watch({ t, g, locale }: { t: Messages["landing"]["watch"]; g: Messages["guide"]["video"]; locale: Locale }) {
  return (
    <div id="watch" className="mx-auto flex max-w-4xl scroll-mt-24 flex-col items-center gap-4 px-4 pb-16 text-center sm:px-6 md:pb-24">
      <h3 className="text-2xl display text-balance text-white sm:text-4xl">{t.title}</h3>
      <p className="max-w-[56ch] text-sunken">{t.body}</p>
      <div className="mt-2 w-full">
        <GuideVideo
          src={VIDEO_FILE}
          poster={POSTER_FILE}
          label={g.label}
          fallback={g.fallback}
          download={format(g.download, { size: format(g.size, { n: (VIDEO_BYTES / 1e6).toFixed(1) }) })}
          tracks={[
            { kind: "captions", src: trackSrc("captions", "en"), srcLang: "en", label: g.captionsEn },
            { kind: "captions", src: trackSrc("captions", "am"), srcLang: "am", label: g.captionsAm, default: locale === "am" },
            { kind: "chapters", src: trackSrc("chapters", locale), srcLang: locale, label: g.chaptersLabel },
          ]}
        />
      </div>
      <p className="text-sm text-sunken">{g.length}</p>
      <Link href={`/${locale}/guide`} className="group inline-flex min-h-11 items-center gap-1 font-medium text-white underline underline-offset-4 decoration-white/40 hover:decoration-white">
        {t.guideLink}
        <ArrowRight aria-hidden="true" className="size-4 transition-transform group-hover:translate-x-1 rtl:rotate-180" />
      </Link>
    </div>
  );
}
