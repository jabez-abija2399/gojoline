/**
 * Content model for a Gojoline site. The AI agent edits `src/site.ts`, which must satisfy `Site`.
 * Keep this file stable: the builder validates against it (scripts/validate.ts).
 */
export type Lang = "en" | "am";

/** Text in one or both languages. Missing languages fall back to the site's first language. */
export type Text = { en?: string; am?: string };

/** Drawings shown where a photo will go, in the site's colours. */
export type ArtName =
  | "coffee"
  | "food"
  | "hotel"
  | "room"
  | "clinic"
  | "school"
  | "fashion"
  | "shopping"
  | "church"
  | "mosque"
  | "event"
  | "people"
  | "home"
  | "mountains"
  | "portrait"
  | "work"
  /** A software product: a desktop dashboard, a phone screen, a rising sales chart. */
  | "dashboard"
  | "mobile"
  | "chart";

export interface Image {
  /**
   * The owner's photo ("/images/<name>") or a sample photo from the library ("/stock/<name>.webp",
   * listed in TEMPLATE.md). Omit to show a drawing instead.
   */
  src?: string;
  /** Which drawing to show while there is no photo (ignored once `src` is set). */
  art?: ArtName;
  alt: Text;
  width?: number;
  height?: number;
}

export interface Link {
  label: Text;
  /** "#contact", "/menu", "tel:+2519...", "https://t.me/name" */
  href: string;
}

/** Money is integer minor units (santim for ETB). 15000 = 150 Birr. */
export interface Price {
  amountMinor: number;
  currency: "ETB" | "USD";
}

export type IconName =
  | "coffee"
  | "utensils"
  | "bed"
  | "stethoscope"
  | "school"
  | "shopping-bag"
  | "church"
  | "calendar"
  | "heart"
  | "home"
  | "map"
  | "scissors"
  | "car"
  | "star"
  | "phone"
  | "check"
  | "wifi"
  | "clock"
  | "users"
  | "shield"
  | "leaf"
  | "award"
  | "globe"
  | "briefcase"
  | "camera"
  | "music"
  | "book"
  | "sparkles"
  | "truck"
  | "key"
  | "building"
  | "sun"
  | "plane"
  | "moon"
  | "droplet"
  | "mail"
  | "message"
  | "baby"
  | "palette"
  | "wrench"
  | "chart"
  | "graduation"
  | "pill"
  | "flask"
  | "mountain"
  | "tree"
  | "gift"
  | "ruler"
  | "bath"
  | "pin"
  | "laptop"
  | "handshake"
  | "mic"
  | "flower"
  | "dumbbell"
  | "bus";

/** A number or short fact with its label: "12" + "rooms", "4.8" + "guest rating". */
export interface Fact {
  value: Text;
  label: Text;
}

export interface HeroSection {
  type: "hero";
  id?: string;
  /**
   * split: text beside a photo. centered: statement, photo below. banner: text on a tinted photo.
   * immersive: a full-screen photo with the text over it (needs a photo). portrait: a person's
   * name and statement beside a tall portrait. poster: a full-width photo with the business name
   * set very large across its lower edge, like a magazine cover (fashion, studios).
   * bento: the first screen as a grid of tiles: the heading on the photo, then the facts, the
   * hours and the two actions as their own tiles (garages, services, rentals).
   */
  variant?: "split" | "centered" | "banner" | "immersive" | "portrait" | "poster" | "bento";
  eyebrow?: Text;
  heading: Text;
  subheading?: Text;
  image?: Image;
  primaryAction?: Link;
  secondaryAction?: Link;
  /** A few words set round a slowly turning circle on the picture: "Since 2014 · Addis Ababa". */
  stamp?: Text;
  /** false hides the opening hours beside a split hero's picture and the "Open now" line (on by default when the business has hours). */
  hours?: boolean;
  /** immersive only: the photo starts inside a rounded frame and opens to the full width as the page scrolls. */
  frame?: boolean;
  /** Up to 4 short facts shown as a strip under the hero. */
  facts?: Fact[];
}

export interface AboutSection {
  type: "about";
  id?: string;
  eyebrow?: Text;
  heading: Text;
  body: Text;
  image?: Image;
  /** Which side the picture sits on, on wide screens. Default "start". */
  imageSide?: "start" | "end";
  /** arch: the picture's top is rounded like a doorway (hotels, weddings, worship). */
  imageShape?: "arch";
  highlights?: Fact[];
  /** Short points shown as a ticked list under the text. */
  points?: Text[];
  action?: Link;
}

export interface MenuItem {
  /** Optional stable name for the item (lowercase words and hyphens): keep it when renaming, so "sold out" stays on it. */
  id?: string;
  /** Filled at build from the section and the id or name (lib/items.ts); never written in site.json. */
  key?: string;
  name: Text;
  description?: Text;
  price?: Price;
  /** Short tag like "New", "Vegan", "Popular" */
  tag?: Text;
  /** A small photo of the dish, for the few signature items. */
  image?: Image;
  /** What the price is for: "per quintal", "per m²", "per day". */
  unit?: Text;
}

export interface MenuSection {
  type: "menu";
  id?: string;
  eyebrow?: Text;
  heading: Text;
  intro?: Text;
  /** list (default): cards with dotted leaders (food, drinks). table: one price table with units and tags in columns (materials, parts, services). */
  layout?: "list" | "table";
  /** dark: the section sits on a dark band in the theme's accent colour. */
  tone?: "dark";
  categories: { name: Text; items: MenuItem[] }[];
}

export interface ServicesSection {
  type: "services";
  id?: string;
  eyebrow?: Text;
  heading: Text;
  intro?: Text;
  /** bento: cards, the first one large. list: compact rows with icons. numbered: 01, 02, 03 columns. */
  variant?: "bento" | "list" | "numbered";
  /** With list or numbered: a photo that stays in place beside the list while it scrolls (computers). */
  image?: Image;
  items: { title: Text; description: Text; price?: Price; icon?: IconName }[];
}

export interface GallerySection {
  type: "gallery";
  id?: string;
  eyebrow?: Text;
  heading: Text;
  intro?: Text;
  /** mosaic: a grid, the first photo large. scroll: one row to swipe through. wall: columns of photos drifting slowly up and down (weddings, events; 6 or more photos). */
  /** prints: photos as white-framed prints laid slightly askew, like a pile on a table (weddings, studios, bakeries). */
  layout?: "mosaic" | "scroll" | "wall" | "prints";
  images: Image[];
}

/** One card with a picture: a room, a property, a tour, a product, a person, a project. */
export interface CardItem {
  /** Optional stable name for the item (lowercase words and hyphens): keep it when renaming, so "sold out" stays on it. */
  id?: string;
  /** Filled at build from the section and the id, page slug or title (lib/items.ts); never written in site.json. */
  key?: string;
  image?: Image;
  title: Text;
  /** A line under the title: a role, a place, a category. */
  subtitle?: Text;
  description?: Text;
  price?: Price;
  /** Words beside the price: "per night", "from", "per month". */
  priceNote?: Text;
  /** A small label on the picture: "For sale", "New", "Best seller". */
  badge?: Text;
  /** More photos of the same thing (a home, a room): swiped inside the card, with a 1/4 counter. Grid layout. */
  photos?: Image[];
  /** Up to 5 short facts: "2 guests", "King bed", "120 m²", "3 days". */
  meta?: Text[];
  action?: Link;
  /**
   * A page of its own for this card (a project's case study, a room, a product, a property, a
   * tour): the card then opens it. Its address is the card's page plus the slug ("/work/addis-rebrand").
   */
  detail?: CardDetail;
}

/** The full story behind a card, shown on its own page. Only what the owner said: never invented. */
export interface CardDetail {
  /** Lowercase words joined by hyphens, unique on the site: "addis-rebrand", "garden-suite". */
  slug: string;
  /** One or two sentences under the title (defaults to the card's description). */
  intro?: Text;
  /** Up to 6 label/value facts shown in a row: Client, Year, Role, Size, Location, Duration. */
  facts?: { label: Text; value: Text }[];
  /** The story in 1 to 6 parts: "The brief", "What we did", "The result"; each may have a photo. */
  blocks?: { heading?: Text; body: Text; image?: Image }[];
  /** 2 to 4 results in big numbers, only ones the owner gave: { value: "2×", label: "enquiries in two months" }. */
  results?: { value: Text; label: Text }[];
  /** What the client said about it, in their words (never invented). */
  quote?: { text: Text; name?: Text; role?: Text };
  /** More photos (up to 12), shown as a gallery that opens large. */
  photos?: Image[];
  /** The main action on the page ("Visit the live site", "Book this room"); defaults to the card's action. */
  link?: Link;
}

/** Cards with pictures: rooms, properties, tours, products, team, projects. */
export interface CardsSection {
  type: "cards";
  id?: string;
  eyebrow?: Text;
  heading: Text;
  intro?: Text;
  /**
   * grid: picture on top, three across. feature: large alternating rows (rooms, projects).
   * scroll: tall picture cards in a row to swipe (destinations, collections).
   * people: portraits with a name and role (doctors, team, stylists).
   * stack: large cards that pile up on each other as the visitor scrolls (rooms, projects, programmes).
   * index: a list of big titles in rows; on a computer the picture follows the mouse (portfolios, projects, collections).
   * pricing: 2 to 4 plans or packages side by side (memberships, wedding packages, course fees): a card with a `badge`
   * ("Most chosen") stands out; `meta` lists what is included; each has its own `action`.
   */
  layout?: "grid" | "feature" | "scroll" | "people" | "stack" | "index" | "pricing";
  /** arch: pictures rounded at the top like a doorway (feature, scroll and people layouts). */
  imageShape?: "arch";
  /** With 4 or more cards carrying 2 or more different badges, pills above let visitors show one kind ("For sale", "For rent"). Default true. */
  filters?: boolean;
  items: CardItem[];
  /** A link under the cards: "See all rooms". */
  action?: Link;
  /** dark: the section sits on a dark band in the theme's accent colour. */
  tone?: "dark";
}

/** A band of big numbers: years, guests, students, homes sold. Only real numbers. */
export interface StatsSection {
  type: "stats";
  id?: string;
  heading?: Text;
  items: Fact[];
  /** dark: on the accent colour. soft: on a light tint. Default "dark". */
  tone?: "dark" | "soft";
}

/** How it works, in order: booking, admissions, how we build. */
export interface StepsSection {
  type: "steps";
  id?: string;
  eyebrow?: Text;
  heading: Text;
  intro?: Text;
  items: { title: Text; description?: Text }[];
  action?: Link;
}

/** Times and what happens then: service times, prayer times, class times, an event programme. */
export interface ScheduleSection {
  type: "schedule";
  id?: string;
  eyebrow?: Text;
  heading: Text;
  intro?: Text;
  /** list: rows. tiles: a tile per time (prayer times, a few sessions). week: a timetable with a column per `day` (classes, gyms, courses), swiped on phones. */
  layout?: "list" | "tiles" | "week";
  /** Show today's date above the times in these calendars (for prayer and service times). */
  dates?: ("gregorian" | "ethiopian" | "hijri")[];
  /** `at`: the time as "HH:MM" (24 hours, Addis Ababa time). With it, the next one is highlighted with a countdown. */
  items: { time: Text; title: Text; note?: Text; at?: string; /** week layout: the day this item is on ("Monday"); items of one day stay together in order. */ day?: Text }[];
  footnote?: Text;
}

/** Topics as tabs: each tab swaps a picture and a short text (programmes, departments, service days). */
export interface TabsSection {
  type: "tabs";
  id?: string;
  eyebrow?: Text;
  heading: Text;
  intro?: Text;
  items: { label: Text; heading?: Text; body: Text; image?: Image; points?: Text[]; action?: Link }[];
}

/** A giving box: amount buttons, once or monthly, what each amount does, a goal bar. The button fills in the giving form. */
export interface GiveSection {
  type: "give";
  id?: string;
  eyebrow?: Text;
  heading: Text;
  intro?: Text;
  amounts: { price: Price; impact?: Text }[];
  /** Offer "monthly" next to "once". */
  monthly?: boolean;
  /** Where the button goes, usually the giving form ("#give"). The amount follows its label, or goes where the label says "{amount}" ("{amount} ይለግሱ"). */
  action: Link;
  /** A campaign goal: how much has come in so far. */
  goal?: { raised: Price; target: Price; label?: Text };
  image?: Image;
}

/**
 * How to pay: Telebirr and bank accounts with a copy button each, then "send the receipt" to the
 * owner's Telegram or WhatsApp. For shops, schools (fees), events, anyone paid by transfer.
 * Only real account details the owner gave; never invent numbers.
 */
export interface PaySection {
  type: "pay";
  id?: string;
  eyebrow?: Text;
  heading: Text;
  intro?: Text;
  methods: {
    /** telebirr, cbe (Commercial Bank of Ethiopia), awash, dashen, abyssinia, other (then `name`). */
    kind: "telebirr" | "cbe" | "awash" | "dashen" | "abyssinia" | "other";
    name?: Text;
    /** The number to pay to: a phone number for Telebirr, an account number for a bank. */
    account: string;
    /** The name the payment goes to, as the payer will see it. */
    holder: Text;
  }[];
  /** A line after the accounts, e.g. "Write your name in the reason". */
  note?: Text;
}

/** A ribbon of short words that moves slowly across the page: what you offer, places, promises. */
export interface MarqueeSection {
  type: "marquee";
  id?: string;
  items: Text[];
  /** dark: on the accent colour. primary: on the brand colour. light: on a soft tint. Default "dark". */
  tone?: "dark" | "primary" | "light";
}

/** One strong sentence in large type: a mission, a verse, a founder's words. */
export interface QuoteSection {
  type: "quote";
  id?: string;
  quote: Text;
  name?: Text;
  role?: Text;
  image?: Image;
}

export interface ContactSection {
  type: "contact";
  id?: string;
  eyebrow?: Text;
  heading: Text;
  intro?: Text;
}

export interface MapSection {
  type: "map";
  id?: string;
  eyebrow?: Text;
  heading: Text;
  /** Place to show, e.g. "Bole, Addis Ababa". Defaults to the English business address. */
  query?: string;
}

export interface TestimonialsSection {
  type: "testimonials";
  id?: string;
  eyebrow?: Text;
  heading: Text;
  /** `name` may be plain text or given per language. `role` says who they are: "Parent, Grade 4", "Stayed in March". */
  items: { quote: Text; name: string | Text; role?: Text }[];
}

export interface FormField {
  /** Key for the answer: lowercase letters, numbers, underscores (e.g. "phone", "guests"). */
  name: string;
  label: Text;
  type: "text" | "email" | "tel" | "date" | "time" | "number" | "select" | "textarea";
  required?: boolean;
  /** For "select": the choices. */
  options?: Text[];
  /** For "number": the smallest and largest answer accepted (whole numbers), e.g. guests 1 to 20. */
  min?: number;
  max?: number;
}

/**
 * A form visitors fill in; answers go to the owner's dashboard and Telegram. A form whose only
 * field is an email is a sign-up list (newsletter): the visitor confirms from an email first.
 */
export interface FormSection {
  type: "form";
  /** Unique form key on the site, e.g. "booking" (lowercase, dashes). Required. */
  id: string;
  kind: "contact" | "booking" | "order" | "registration";
  eyebrow?: Text;
  heading: Text;
  intro?: Text;
  fields: FormField[];
  submitLabel: Text;
  successMessage: Text;
}

/**
 * Bookings with real open times: visitors pick a service, a day and a free time, and get a booking
 * number and their own booking page; the owner confirms. Opening hours, slot length, how many at
 * once and the bookable services are the owner's (dashboard → Business info → Bookings), read live.
 * `services` lists what the site shows here (from the site's own services or cards; `duration` in
 * minutes) and is what the owner's setup starts from. Never write booking code; just add this.
 */
export interface BookingSection {
  type: "booking";
  id?: string;
  eyebrow?: Text;
  heading: Text;
  intro?: Text;
  services?: { id?: string; name: Text; description?: Text; duration: number; price?: Price }[];
}

/** One customer review as the site shows it (approved by the owner; set by Gojoline at publish, never written by hand). */
export interface ShownReview {
  /** The customer's name, or only their initials when they asked for that. */
  name: string;
  /** 1 to 5 stars, when the customer gave a rating. */
  rating?: number;
  text: string;
  /** YYYY-MM-DD (Addis Ababa) the review was written. */
  date: string;
  /** That day as each language shows it (baked at publish, so pages need no calendar code). */
  dates?: Partial<Record<Lang, string>>;
  lang?: Lang;
  /** The owner's short public answer. */
  reply?: string;
}

/**
 * The reviews baked in at publish: the newest approved ones (up to 30), how many are approved, and
 * the average of every rating customers gave (approved and hidden reviews, so hiding one can't lift
 * it) once 3 have one.
 */
export interface ReviewsShown {
  items: ShownReview[];
  /** All approved reviews (more than the newest shown). */
  count: number;
  /** Ratings in the average: every review with a rating that isn't deleted or waiting (approved or hidden). */
  rated: number;
  /** Average of those ratings, one decimal; null under 3 of them. */
  average: number | null;
  /**
   * In a published page's data only: how many reviews the prerendered list holds. The list itself
   * stays out of the data (it is never re-rendered in the browser), so each review is in the page once.
   */
  listed?: number;
}

/**
 * Reviews customers write on the site ("Write a review"); the owner approves each one, and approved
 * ones appear here after the next publish. Add it when the owner wants customer reviews. Never write
 * reviews, names, ratings or `shown` yourself: Gojoline fills `shown` from real, approved reviews.
 */
export interface ReviewsSection {
  type: "reviews";
  id?: string;
  eyebrow?: Text;
  heading: Text;
  intro?: Text;
  /** Set by Gojoline at publish (never in site.json). */
  shown?: ReviewsShown;
  /** The section's own words, set by the template (never in site.json). */
  words?: Partial<Record<Lang, Record<string, string>>>;
}

/** Experience, education or milestones, newest first: CVs, portfolios, "our story". */
export interface TimelineSection {
  type: "timeline";
  id?: string;
  eyebrow?: Text;
  heading: Text;
  intro?: Text;
  items: { period: Text; title: Text; place?: Text; description?: Text }[];
}

/**
 * News and updates: a new dish, holiday hours, an event, a finished project. Newest first. On the
 * home page show the latest few (`limit`) with an `action` to a "/news" page that lists them all.
 */
export interface PostsSection {
  type: "posts";
  id?: string;
  eyebrow?: Text;
  heading: Text;
  intro?: Text;
  /** Newest first is enforced by date; add a new post as an item with today's date. Leave out when `from` is set. */
  items?: Post[];
  /**
   * Show the newest posts of another page's posts section instead of writing them twice: the home
   * page teaser uses `"from": "/news"` with `limit: 3`. The posts are written only on that page.
   */
  from?: string;
  /** Show only the newest N here (home page teaser). */
  limit?: number;
  /** "All news" link, usually to "/news". */
  action?: Link;
}

export interface Post {
  title: Text;
  /** YYYY-MM-DD (Gregorian). Shown in both calendars on Amharic pages. */
  date: string;
  /** One or two sentences: what visitors see in the list. */
  summary: Text;
  /** The full post, shown when a visitor opens it. Plain text, line breaks kept. */
  body?: Text;
  image?: Image;
  /** Small label: "New", "Event", "Offer". */
  tag?: Text;
}

/** Questions customers always ask, each with a short answer. */
export interface FaqSection {
  type: "faq";
  id?: string;
  eyebrow?: Text;
  heading: Text;
  intro?: Text;
  items: { question: Text; answer: Text }[];
}

/** A band that asks for one thing: book, call, order, visit. Good near the end of a page. */
export interface CtaSection {
  type: "cta";
  id?: string;
  heading: Text;
  body?: Text;
  primaryAction: Link;
  secondaryAction?: Link;
  /** A photo behind the band (darkened so the text stays readable). */
  image?: Image;
}

/**
 * A section written for this one site when no other section fits (pilot, docs/DECISIONS.md
 * 2026-12-01). Its component is src/custom/<id>.tsx, written by Gojoline's custom-section tool
 * and checked before it builds; it may use React and src/custom-api.ts only. Every word it shows
 * comes from `content`, never from the code, so every language works.
 */
export interface CustomSection {
  type: "custom";
  /** Names its code file (src/custom/<id>.tsx) and is the section's anchor on the page. */
  id: string;
  /** What it is, for the builder and admins ("Roast timeline"). Not shown on the site. */
  name: string;
  /** Everything it shows: words as Text, pictures as Image, links, prices, numbers, on/off switches, and lists or groups of these. */
  content: { [key: string]: CustomValue };
  /** The closest standard section with the same words, shown if the code fails in a browser. */
  fallback?: Exclude<Section, CustomSection>;
}

export type CustomValue = Text | Image | Link | Price | number | boolean | CustomValue[] | { [key: string]: CustomValue };

export type Section =
  | HeroSection
  | AboutSection
  | MenuSection
  | ServicesSection
  | GallerySection
  | ContactSection
  | MapSection
  | TestimonialsSection
  | TimelineSection
  | PostsSection
  | PaySection
  | FaqSection
  | CtaSection
  | FormSection
  | BookingSection
  | ReviewsSection
  | CardsSection
  | StatsSection
  | StepsSection
  | ScheduleSection
  | QuoteSection
  | MarqueeSection
  | TabsSection
  | GiveSection
  | CustomSection;

export interface Page {
  /** "/" for the home page, otherwise "/menu", "/about" (lowercase, no trailing slash) */
  path: string;
  title: Text;
  /** Label in the navigation. Omit to hide the page from the nav. */
  nav?: Text;
  description?: Text;
  sections: Section[];
}

export interface Theme {
  /** Main brand colour for buttons and links (hex). Needs 4.5:1 contrast with white. */
  primary: string;
  /** Accent for highlights and dark bands (hex). Needs 4.5:1 contrast with white. */
  accent: string;
  /** Page background (hex), usually a very light tint. */
  background: string;
  /** Body text (hex). Needs 4.5:1 contrast with the background. */
  text: string;
  /**
   * A bright fill (hex) for stripes, stickers, badges and marker swipes: safety yellow, Meskel
   * yellow, tibeb gold. Never used for text; text on it is black or white, whichever reads.
   */
  highlight?: string;
  /** condensed: tall narrow heavy headings (construction, garages, gyms). editorial: a light magazine serif (weddings, studios). */
  font: "modern" | "classic" | "friendly" | "elegant" | "grotesk" | "condensed" | "editorial";
  radius: "none" | "small" | "medium" | "large";
  /**
   * The site's character. warm (default): soft cards, coloured accents. editorial: light serif
   * headlines, small capital labels, lots of air (hotels, weddings, fashion, property).
   * bold: very large heavy headlines, pill buttons (people, tours, causes, agencies).
   * clean: crisp and calm, soft shadows (clinics, schools, companies).
   * luxe: high-fashion editorial: hairline rules, tracked capitals, no card boxes, a woven
   * border under the hero (fashion, tailors). swiss: a strict grid, numbered sections, square
   * corners, tabular figures and a hazard stripe (building materials, contractors, industry).
   * bento: everything in rounded tiles, tight gaps, bold numbers (garages, rentals, services).
   * organic: soft and playful: round shapes, scalloped edges, pill labels (bakeries, cafés, children).
   * cinematic: told like a film: big light serif titles numbered as chapters, galleries on dark bands (weddings, photographers).
   * brutal: thick ink borders and hard offset shadows, bold labels on the highlight (training centres, tutors, youth).
   * calm: quiet and spacious: hairlines, generous space, no decoration (pharmacies, counselling, clinics).
   * kinetic: condensed capitals, huge stacked headlines with an outlined word, dark bands (gyms, sports, events).
   * grand: luxury hospitality: oversized light serif titles with an italic turn, champagne hairlines and
   * frames, asymmetric photos that open like curtains and drift as the page scrolls, quotes in large
   * italic type (resorts, boutique hotels, fine dining, spas).
   * avant: an experimental studio: black and white with one electric colour (`primary`), huge
   * grotesque words that move apart as the page scrolls, a broken grid of grey photos that colour
   * and bend on hover, overlapping titles, a cursor ring and buttons that lean towards the pointer
   * (creative agencies, design and architecture studios, artists).
   * precise: a software product in the Swiss manner: a strict grid drawn in hairlines, tight
   * neutral type with one accent, product drawings that come alive, quiet cards with fine borders
   * (apps, software, online services, fintech).
   * monochrome: a fashion house's shop set like a magazine: black and white (the photos carry the
   * colour), a light serif, small tracked capitals, the name centred over the page, products as tall
   * portraits with the price beneath, categories as big titles (fashion, design shops, concept stores).
   * drafting: set like a drawing sheet: warm paper, black ink, a faint drafting grid, projects
   * numbered A-01, facts as a title block, large photographs, much space (architects, interior
   * designers, engineers, furniture makers).
   * noir: fine dining by candlelight: the page turns dark (the accent becomes the room, the
   * background colour the ink, the primary the brass details), photos rise out of the dark, centred
   * serif titles, a menu like a printed card (restaurants, bars, chef's tables, wine and coffee rooms).
   * folio: a creative developer's notebook: a dot grid, labels in monospace like code comments, a
   * huge name that moves as the page scrolls, work as an index whose picture follows the pointer,
   * a cursor ring and leaning buttons (developers, designers, illustrators, freelancers).
   * estate: a luxury property magazine: sand paper, deep forest ink (the accent), a heavy serif with
   * large prices, the month's listing as a spread, listings in an uneven grid, filters as one search
   * bar (property agencies, developers, holiday rentals, serviced apartments).
   * voyage: a journey told as the page scrolls: full-screen photos as numbered chapters with words
   * laid over them, destinations as staggered prints, the route beside a photo that stays (travel
   * companies, tour operators, lodges, expeditions).
   * museum: a gallery's white walls: a huge exhibition title, works hung on a pale wall with a wall
   * label beneath (artist, title in italics, medium, size), an uneven hang, a red dot for sold works,
   * events as a programme, the lights coming up on each work as it scrolls in (galleries, museums,
   * art fairs, artists' collectives, cultural centres).
   */
  style?: "warm" | "editorial" | "bold" | "clean" | "luxe" | "swiss" | "bento" | "organic" | "cinematic" | "brutal" | "calm" | "kinetic" | "grand" | "avant" | "precise" | "monochrome" | "drafting" | "noir" | "folio" | "estate" | "voyage" | "museum";
  /**
   * The site's one signature detail, a band on the lower edge of the home page's first section in
   * the theme's own colours: tibeb (a woven border, like the edge of a shamma), mesob (a woven
   * zigzag, like a mesob basket). Leave it out for none. Only warm, editorial, bold, clean, bento,
   * organic, cinematic, brutal and kinetic show it; other styles ignore it.
   */
  signature?: "tibeb" | "mesob";
}

export interface Business {
  phone?: string;
  email?: string;
  /** Telegram username without @ */
  telegram?: string;
  whatsapp?: string;
  address?: Text;
  hours?: { days: Text; time: Text }[];
  /**
   * The same hours by weekday, 24-hour Addis Ababa time ("08:00"–"21:00"; a close at or before the
   * open runs past midnight), null for closed. With it the site says "Open now · closes 9:00 PM".
   * Days left out are unknown.
   */
  week?: Week;
  /** From the owner's dashboard, at runtime only (never in site.json or the built pages): the Addis day they marked "closed today". */
  closedOn?: string;
  /** Owner's dashboard only: closed until they say otherwise. */
  closedForNow?: boolean;
  social?: { facebook?: string; instagram?: string; tiktok?: string };
  /**
   * How customers can pay, as the owner said it (never guess): shown as one line, "We accept
   * Telebirr · CBE · Cash", in the contact section and the footer. Account kinds of a `pay`
   * section are added by themselves.
   */
  payWith?: PayWay[];
}

/** Ways to pay a business shows: telebirr, cbe (Commercial Bank of Ethiopia), awash, dashen, abyssinia, bank (another bank's transfer), cash, card. */
export type PayWay = "telebirr" | "cbe" | "awash" | "dashen" | "abyssinia" | "bank" | "cash" | "card";

export type Week = Partial<Record<"mon" | "tue" | "wed" | "thu" | "fri" | "sat" | "sun", { open: string; close: string } | null>>;

export interface Ordering {
  enabled: boolean;
  /** Offer delivery as well as pickup (the visitor writes where to). */
  delivery?: boolean;
}

export interface Site {
  name: Text;
  tagline?: Text;
  /** Short lines in a thin moving strip above the menu: "Order on Telegram", "Pay on delivery". */
  announcement?: Text[];
  /** First language is the default (served at "/"); the second is served under "/am" or "/en". */
  languages: Lang[];
  theme: Theme;
  business: Business;
  /**
   * Visitors order from the site: every priced menu item and card gets an "Add" button, a basket
   * bar shows the total, and the order opens the owner's Telegram (or WhatsApp) with the message
   * already written. Turn on for cafés, restaurants, bakeries, shops and anyone who sells items
   * with prices, when `business.telegram` or `business.whatsapp` is set. Not for rooms, plans,
   * tours, appointments or medicines.
   */
  ordering?: Ordering;
  pages: Page[];
  /** Built for each page's browser data (the kinds of its `pay` sections' accounts). Never in site.json. */
  payKinds?: PayWay[];
  /** Filled in by Gojoline at publish time. Do not edit. */
  meta?: { url?: string; siteId?: string; dataApiUrl?: string; reportUrl?: string; badge?: boolean };
}
