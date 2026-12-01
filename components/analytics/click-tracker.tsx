"use client";

import { useEffect } from "react";
import { countPostVisit, trackClicks } from "@/lib/analytics/click-beacon";

/**
 * Counts clicks on the links that matter for the admin's analytics, and visits from Gojoline's
 * own posts (lib/analytics/click-beacon.ts, shared with the script-light home page).
 */
export function ClickTracker() {
  useEffect(() => {
    countPostVisit();
    return trackClicks();
  }, []);
  return null;
}
