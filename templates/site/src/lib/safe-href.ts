/**
 * Links a site may show: same-page anchors, its own pages (never `//`, which leaves the site),
 * phone, mail and https. One rule for the schema (schema-parts.ts) and <ContentLink> at runtime;
 * no imports, so it costs the page nothing.
 */
export const SAFE_HREF = /^(#[\w-]*|\/(?!\/)[\w\-/#]*|tel:\+?[\d\s-]+|mailto:[^\s<>"]+|https:\/\/[^\s<>"]+)$/;
