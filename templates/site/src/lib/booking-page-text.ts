import type { Lang } from "./types";

/*
 * Words for the booking page only (loaded with it, never with the sheet or other pages). {business}
 * is the site's own name. The Amharic was drafted by the build agent and needs the native-speaker review.
 */
const words = {
  en: {
    loading: "Loading your booking…",
    person1: "1 person",
    peopleN: "{n} people",
    expiry: "If it isn't confirmed by {when}, the time goes back and you can book again.",
    cancelHint: "You can cancel here until {n} hours before.",
    booking: "Booking {number}",
    status: { requested: "Not confirmed yet", confirmed: "Confirmed", done: "Done. Thank you!", no_show: "Marked as missed", cancelled: "Cancelled", expired: "Not confirmed in time" },
    next: {
      requested: "{business} hasn't confirmed yet. Your time is held for you. This page shows it when they confirm.",
      confirmed: "Your booking is confirmed. Please come on time.",
      done: "Thank you for coming!",
      no_show: "{business} marked this booking as missed. Contact them to book again.",
      cancelledOwner: "{business} cancelled this booking. Contact them if you have a question.",
      cancelledCustomer: "You cancelled this booking.",
      expired: "{business} didn't confirm this booking in time, so the time went back. Book again or contact them.",
    },
    when: "When",
    what: "What",
    forPeople: "For",
    cancel: "Cancel my booking",
    cancelAsk: "Cancel this booking? The time goes back to other customers.",
    cancelYes: "Yes, cancel it",
    keep: "Keep it",
    cancelled: "Your booking is cancelled.",
    tooLate: "It's too close to the time to cancel here. Please call {business}.",
    callToChange: "To change or cancel, call {business}",
    callShop: "Call {business}",
    refresh: "Refresh",
    checked: "Updated {time}: {status}",
    none: "Open the link you got when you booked to see your booking here.",
    notFound: "We couldn't find this booking. Check that you opened the whole link.",
    down: "Couldn't load your booking. Check your connection and try again.",
    failed: "Couldn't do that. Check your connection and try again.",
    home: "Back to the home page",
  },
  am: {
    loading: "ቀጠሮዎ እየተጫነ ነው…",
    person1: "1 ሰው",
    peopleN: "{n} ሰዎች",
    expiry: "እስከ {when} ካልተረጋገጠ ሰዓቱ ይለቀቃል፤ እንደገና መያዝ ይችላሉ።",
    cancelHint: "እስከ {n} ሰዓት በፊት እዚህ መሰረዝ ይችላሉ።",
    booking: "ቀጠሮ {number}",
    status: { requested: "ገና አልተረጋገጠም", confirmed: "ተረጋግጧል", done: "ተጠናቋል። እናመሰግናለን!", no_show: "አልመጡም ተብሏል", cancelled: "ተሰርዟል", expired: "በጊዜው አልተረጋገጠም" },
    next: {
      requested: "{business} ገና አላረጋገጠም። ሰዓትዎ ተይዞልዎታል። ሲያረጋግጡ ይህ ገጽ ያሳያል።",
      confirmed: "ቀጠሮዎ ተረጋግጧል። እባክዎ በሰዓቱ ይምጡ።",
      done: "ስለመጡ እናመሰግናለን!",
      no_show: "{business} ይህን ቀጠሮ እንዳልመጡ ምልክት አድርጓል። እንደገና ለመያዝ ያግኟቸው።",
      cancelledOwner: "{business} ይህን ቀጠሮ ሰርዞታል። ጥያቄ ካለዎት ያግኟቸው።",
      cancelledCustomer: "ይህን ቀጠሮ ሰርዘዋል።",
      expired: "{business} ይህን ቀጠሮ በጊዜው ስላላረጋገጠ ሰዓቱ ተለቋል። እንደገና ይያዙ ወይም ያግኟቸው።",
    },
    when: "መቼ",
    what: "ምን",
    forPeople: "ለ",
    cancel: "ቀጠሮዬን ሰርዝ",
    cancelAsk: "ይህ ቀጠሮ ይሰረዝ? ሰዓቱ ለሌሎች ደንበኞች ክፍት ይሆናል።",
    cancelYes: "አዎ፣ ይሰረዝ",
    keep: "ይቆይ",
    cancelled: "ቀጠሮዎ ተሰርዟል።",
    tooLate: "እዚህ ለመሰረዝ ሰዓቱ በጣም ቀርቧል። እባክዎ ወደ {business} ይደውሉ።",
    callToChange: "ለመቀየር ወይም ለመሰረዝ ወደ {business} ይደውሉ",
    callShop: "ወደ {business} ይደውሉ",
    refresh: "አድስ",
    checked: "{time} ላይ ታድሷል፦ {status}",
    none: "ቀጠሮዎን እዚህ ለማየት ሲይዙ ያገኙትን ሊንክ ይክፈቱ።",
    notFound: "ይህን ቀጠሮ ማግኘት አልተቻለም። ሙሉውን ሊንክ መክፈትዎን ያረጋግጡ።",
    down: "ቀጠሮዎን መጫን አልተቻለም። ግንኙነትዎን አረጋግጠው እንደገና ይሞክሩ።",
    failed: "አልተቻለም። ግንኙነትዎን አረጋግጠው እንደገና ይሞክሩ።",
    home: "ወደ መነሻ ገጽ ይመለሱ",
  },
} as const;

export type PageWords = (typeof words)["en"];
export const pageWords = (lang: Lang): PageWords => words[lang] as unknown as PageWords;
export const fill = (s: string, v: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (m, k: string) => (k in v ? String(v[k]) : m));
