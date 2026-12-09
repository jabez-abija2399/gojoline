"use client";

import Link from "next/link";
import { savePresetChoice } from "@/components/builder/start-prompt";

/** A link to sign-in that remembers which real site was picked, so that template opens after. */
export function StartFromLink({ href, preset, className, label, children }: { href: string; preset: string; className?: string; /** An accessible name when the visible words alone are not enough. */ label?: string; children: React.ReactNode }) {
  return (
    <Link href={href} onClick={() => savePresetChoice(preset)} className={className} aria-label={label} data-track="use_template">
      {children}
    </Link>
  );
}
