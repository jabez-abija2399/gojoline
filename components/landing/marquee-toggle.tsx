"use client";

import { useEffect, useRef, useState } from "react";
import { Pause, Play } from "lucide-react";

/** Pause and play for the marquee (WCAG 2.2.2: moving content can be stopped on any device). */
export function MarqueeToggle({ label, row }: { label: string; /** The list, drawn once by the page. */ row: React.ReactNode }) {
  const [paused, setPaused] = useState(false);
  // It only moves while on screen: no animation work while the page loads or it's scrolled away.
  const [visible, setVisible] = useState(false);
  // The copy that makes the loop seamless is added the first time it comes into view: the page
  // starts up with half as many elements to take over.
  const [copied, setCopied] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => {
      setVisible(!!e?.isIntersecting);
      // Less motion: the list stands still and wraps, so no copy is needed.
      if (e?.isIntersecting && !matchMedia("(prefers-reduced-motion: reduce)").matches) setCopied(true);
    });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <div ref={ref} data-marquee="" data-paused={paused || undefined} data-running={visible || undefined} className="marquee-wrap flex flex-col items-center gap-4">
      <div className="marquee group relative flex w-full [mask-image:linear-gradient(to_right,transparent,black_8%,black_92%,transparent)]">
        {row}
        {copied && (
          <div aria-hidden="true" inert className="marquee-copy flex shrink-0">
            {row}
          </div>
        )}
      </div>
      <button type="button" data-marquee-toggle="" title={label} aria-pressed={paused} onClick={() => setPaused((p) => !p)} className="marquee-toggle inline-flex size-11 items-center justify-center rounded-full border border-line bg-white text-ink transition-colors hover:border-faint">
        <Play aria-hidden="true" className={`size-4 ${paused ? "" : "hidden"}`} />
        <Pause aria-hidden="true" className={`size-4 ${paused ? "hidden" : ""}`} />
        <span className="sr-only">{label}</span>
      </button>
    </div>
  );
}
