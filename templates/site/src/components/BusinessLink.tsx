import type { ReactNode } from "react";
import { useSite } from "../lib/context";

/** The business's phone (tel:) or email (mailto:) from its details: the only way special sections link to them. */
export function BusinessLink({ kind, className, children }: { kind: "phone" | "email"; className?: string; children?: ReactNode }) {
  const b = useSite().site.business;
  const value = kind === "phone" ? b.phone : b.email;
  if (!value) return null;
  const href = kind === "phone" ? `tel:${value.replace(/[^\d+]/g, "")}` : `mailto:${value}`;
  return (
    <a href={href} className={className}>
      {children ?? value}
    </a>
  );
}
