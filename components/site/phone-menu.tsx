"use client";

import { useEffect, useRef } from "react";
import { wirePhoneMenu } from "./phone-menu-behaviour";

/**
 * The marketing pages' menu on phones. A native <details>, so it opens without script; with
 * script it also closes the way people expect (phone-menu-behaviour.ts).
 */
export function PhoneMenu({ label, children }: { label: React.ReactNode; children: React.ReactNode }) {
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => (ref.current ? wirePhoneMenu(ref.current) : undefined), []);
  return (
    <details ref={ref} data-phone-menu="" className="group relative md:hidden">
      <summary className="flex size-11 cursor-pointer list-none items-center justify-center rounded-full border border-line bg-white font-medium text-ink hover:bg-sunken [&::-webkit-details-marker]:hidden">{label}</summary>
      {children}
    </details>
  );
}
