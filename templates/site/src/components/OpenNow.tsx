import { useEffect, useState } from "react";
import { useSite } from "../lib/context";
import type { Week } from "../lib/types";

/** Whether a week has any day set (otherwise there is nothing to work out). */
export function hasWeek(week: Week | undefined): week is Week {
  return Boolean(week && Object.values(week).some((d) => d !== undefined));
}

/**
 * "Open now · closes 9:00 PM", worked out in the visitor's browser (the page is made at publish
 * time, so it can't know the hour). Until then it shows `before` in the same place, so nothing
 * moves (the dot beside it stays hidden: design.css); it checks again each minute. The working
 * out and its words (lib/open-now.ts) load after the page, so the first load stays small.
 * Nothing at all when the owner set no weekly hours.
 */
export function OpenNow({ before = " ", className = "" }: { before?: string; className?: string }) {
  const { site, lang } = useSite();
  const { week, closedForNow, closedOn } = site.business;
  const [now, setNow] = useState<{ line: string; open: boolean } | null>(null);
  useEffect(() => {
    if (!hasWeek(week)) return;
    let stop: (() => void) | undefined;
    let stopped = false;
    void import("../lib/open-now").then((m) => {
      if (!stopped) stop = m.watchOpen(week, { forNow: closedForNow, on: closedOn }, lang, setNow);
    });
    return () => {
      stopped = true;
      stop?.();
    };
  }, [week, closedForNow, closedOn, lang]);
  if (!hasWeek(week)) return null;
  return <span className={`open-now ${now ? "is-ready" : ""} ${now?.open ? "is-open" : ""} ${className}`}>{now?.line ?? before}</span>;
}
