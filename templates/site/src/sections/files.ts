/*
 * Which file in this folder draws each section type (sections/components.ts imports them). Plain
 * data and no imports: the build's plugin (scripts/only-used-styles.ts) leaves out the files a
 * site doesn't use and, in the browser build, gives each used section its own small script; the
 * prerender preloads exactly the sections each page shows (entry-server's `sectionFiles`).
 */

/** Each section file (without `.tsx`) and the section type it draws. */
export const SECTION_FILES: Record<string, string> = {
  About: "about", Booking: "booking", Cards: "cards", Contact: "contact", Cta: "cta", Faq: "faq", Form: "form", Gallery: "gallery", Give: "give", Hero: "hero",
  MapEmbed: "map", Marquee: "marquee", Menu: "menu", Pay: "pay", Posts: "posts", Quote: "quote", Reviews: "reviews", Schedule: "schedule", Services: "services",
  Stats: "stats", Steps: "steps", Tabs: "tabs", Testimonials: "testimonials", Timeline: "timeline", Custom: "custom",
};

/** The file for a section type (a function, so the page script, which only needs sectionTypesOf, doesn't carry the table). */
export function fileOfType(type: string): string | undefined {
  return Object.keys(SECTION_FILES).find((file) => SECTION_FILES[file] === type);
}

/**
 * The section types a page draws: its sections, and the standard section a special section falls
 * back to when its own code can't run (sections/Custom.tsx draws it then).
 */
export function sectionTypesOf(sections: readonly { type: string; fallback?: { type: string } }[]): string[] {
  return [...new Set(sections.flatMap((s) => (s.type === "custom" && s.fallback ? [s.type, s.fallback.type] : [s.type])))];
}

/** The modules (as Vite's manifest names them) of the sections a page draws. */
export function sectionModules(sections: readonly { type: string; fallback?: { type: string } }[]): string[] {
  return sectionTypesOf(sections).flatMap((t) => {
    const file = fileOfType(t);
    return file ? [`src/sections/${file}.tsx`] : [];
  });
}
