import { useEffect, useState } from "react";
import { useSite } from "../lib/context";
import { publishMeta } from "../lib/meta";
import { hasWeek, openLine, openState } from "../lib/open-now";

/**
 * "Open now · closes 9:00 PM", worked out in the visitor's browser (the page is made at publish
 * time, so it can't know the hour). Until then it shows `before` in the same place, so nothing
 * moves (the dot beside it stays hidden: design.css); it checks again each minute. Nothing at
 * all when the owner set no weekly hours.
 */
export function OpenNow({ before = " ", className = "" }: { before?: string; className?: string }) {
  const { site, lang } = useSite();
  const { week, closedForNow, closedOn } = site.business;
  const [now, setNow] = useState<{ line: string; open: boolean } | null>(null);
  useEffect(() => {
    if (!hasWeek(week)) return;
    const update = () => {
      const state = openState(week, Date.now(), { forNow: closedForNow, on: closedOn });
      const line = state ? openLine(state, lang) : null;
      // Same words as a minute ago: keep the same object, so nothing re-renders.
      setNow((was) => (line === null ? null : was?.line === line ? was : { line, open: state!.open }));
    };
    // "Closed today" only comes with the live details: on a live site, wait a moment before saying
    // "open", so the line doesn't say open and then closed. Closed can show at once.
    const first = openState(week, Date.now(), { forNow: closedForNow, on: closedOn });
    const wait = first?.open && publishMeta.dataApiUrl && publishMeta.siteKey ? setTimeout(update, 1500) : (update(), undefined);
    const id = setInterval(update, 60_000);
    return () => {
      clearTimeout(wait);
      clearInterval(id);
    };
  }, [week, closedForNow, closedOn, lang]);
  if (!hasWeek(week)) return null;
  return <span className={`open-now ${now ? "is-ready" : ""} ${now?.open ? "is-open" : ""} ${className}`}>{now?.line ?? before}</span>;
}
