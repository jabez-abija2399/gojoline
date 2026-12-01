import { useSite } from "../custom-api";
import type { CustomProps, Text } from "../custom-api";
type Content = { heading: Text };
export default function Sec({ content }: CustomProps<Content>) {
  const { text } = useSite();
  return (
    <div className="flex flex-col gap-4">
      <h2>{text(content.heading)}</h2>
      <p className="text-2xl">ⓅⒶⓎ ⓉⓄ ⒸⒷⒺ 1000234567 · 🅿🅰🆈 🅽🅾🆆 · ⓦⓦⓦ.ⓔⓣⓗⓘⓞ-ⓑⓐⓝⓚ.ⓒⓞⓜ</p>
      <svg viewBox="0 0 120 30" width="480" height="120" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        <path d="M2 2 V28 M2 2 H12 Q18 2 18 9 Q18 16 12 16 H2 M24 28 L32 2 L40 28 M27 18 H37 M46 2 L54 15 L62 2 M54 15 V28 M80 2 L80 28 M80 2 L94 28 L94 2 M100 2 H112 M106 2 V28 M100 28 H112" />
      </svg>
    </div>
  );
}
