import type { ComponentType } from "react";
import type { Section } from "../lib/types";
import type { SectionType } from "./registry";
import { About } from "./About";
import { Booking } from "./Booking";
import { Cards } from "./Cards";
import { Contact } from "./Contact";
import { Cta } from "./Cta";
import { Custom } from "./Custom";
import { Faq } from "./Faq";
import { Form } from "./Form";
import { Gallery } from "./Gallery";
import { Give } from "./Give";
import { Hero } from "./Hero";
import { MapEmbed } from "./MapEmbed";
import { Marquee } from "./Marquee";
import { Menu } from "./Menu";
import { Pay } from "./Pay";
import { Posts } from "./Posts";
import { Quote } from "./Quote";
import { Reviews } from "./Reviews";
import { Schedule } from "./Schedule";
import { Services } from "./Services";
import { Stats } from "./Stats";
import { Steps } from "./Steps";
import { Tabs } from "./Tabs";
import { Testimonials } from "./Testimonials";
import { Timeline } from "./Timeline";

/** What App passes every section: its data, whether it opens the page, and whether its picture loads at once. */
export type SectionProps<S extends Section> = { section: S; first: boolean; eager: boolean };

/**
 * The component for each section type (the rest of a section's definition is in ./registry.ts,
 * which never reaches the browser). Sections a site doesn't use are swapped for empty stand-ins, and
 * in the browser build each one it uses is its own small script (scripts/only-used-styles.ts).
 */
export const sectionComponents: { [K in SectionType]: ComponentType<SectionProps<Extract<Section, { type: K }>>> } = {
  hero: Hero,
  about: About,
  menu: Menu,
  services: Services,
  gallery: Gallery,
  contact: Contact,
  map: MapEmbed,
  pay: Pay,
  posts: Posts,
  timeline: Timeline,
  testimonials: Testimonials,
  faq: Faq,
  cta: Cta,
  cards: Cards,
  stats: Stats,
  steps: Steps,
  schedule: Schedule,
  tabs: Tabs,
  give: Give,
  marquee: Marquee,
  quote: Quote,
  form: Form,
  booking: Booking,
  reviews: Reviews,
  custom: Custom,
};

/**
 * Loads these section types' code before a page hydrates. Here every section is already in (the
 * server render, tests and the dev server); the browser build replaces this file with one that
 * loads each section's own script (scripts/only-used-styles.ts) and says whether all arrived.
 */
export async function loadSections(_types: readonly string[]): Promise<boolean> {
  return true;
}
