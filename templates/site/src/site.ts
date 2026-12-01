import { bakedLive, mergeLive } from "./lib/live";
import { sharePosts } from "./lib/posts";
import { bakedReviews, withReviews } from "./lib/reviews";
import { REVIEW_WORDS } from "./lib/review-words";
import type { Site } from "./lib/types";
import data from "./site.json";

/**
 * The website's content lives in src/site.json (edited by Gojoline's AI and the owner's
 * dashboard). This file gives it its type, with the owner's quick details (dashboard → Business
 * info, as they were at publish) on top, and the customer reviews the owner approved (baked in at
 * publish, never written into site.json); scripts/validate.ts checks site.json at build time.
 */
export const site = withReviews(sharePosts(mergeLive(data as Site, bakedLive())), bakedReviews(import.meta.env.VITE_REVIEWS), REVIEW_WORDS);
