"use client";

import { useEffect, useState } from "react";
import { ArrowUp } from "lucide-react";
import { stickyStart } from "./sticky-start";

/**
 * Phones: the hero box's action again once the box has scrolled away, so the way in is always one
 * tap. Rendered after the hero's section, not inside it: the section is its own stacking layer
 * (`isolate`), which would put later sections on top of this button. The script-light page wires
 * the same markup (lib/landing/lite/client/stage.ts).
 */
export function StickyStartButton({ label }: { label: string }) {
  const [on, setOn] = useState(false);
  useEffect(() => stickyStart(document.querySelector<HTMLFormElement>("form[data-stage-form]"), setOn), []);
  return (
    <a
      href="#hero-prompt"
      data-sticky-start=""
      hidden={!on}
      onClick={(e) => {
        e.preventDefault();
        const box = document.getElementById("hero-prompt");
        box?.scrollIntoView({ block: "center" });
        box?.focus({ preventScroll: true });
      }}
      className="fixed inset-x-3 bottom-[calc(0.75rem+env(safe-area-inset-bottom))] z-30 flex min-h-12 items-center justify-center gap-2 rounded-full bg-coral px-5 text-lg font-semibold text-on-coral shadow-[0_12px_30px_-10px_rgb(18_18_18/0.5)] sm:hidden"
    >
      {label}
      <ArrowUp aria-hidden="true" className="size-5" strokeWidth={2.5} />
    </a>
  );
}
