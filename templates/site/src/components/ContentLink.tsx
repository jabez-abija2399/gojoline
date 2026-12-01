import type { ReactNode } from "react";
import { useSite } from "../lib/context";
import { SAFE_HREF } from "../lib/safe-href";
import type { Link } from "../lib/types";

/**
 * A link from content (custom sections' only way to link out). The address is checked again
 * here, whatever the code passes; outside links open in the same tab with no referrer or opener.
 */
export function ContentLink({ link, className, children }: { link: Link | undefined; className?: string; children?: ReactNode }) {
  const { text, href } = useSite();
  if (!link || typeof link.href !== "string" || !SAFE_HREF.test(link.href)) return null;
  const outside = link.href.startsWith("https://");
  return (
    <a href={href(link.href)} className={className} rel={outside ? "noopener noreferrer" : undefined}>
      {children ?? text(link.label)}
    </a>
  );
}
