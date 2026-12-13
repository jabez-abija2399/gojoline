/**
 * The places a showcase card may name (2026-12-12): known towns, and known areas of Addis Ababa.
 * An allowlist, not a filter: whatever else an address holds (a street, a landmark, a compound,
 * a person's name, an email) is never shown. Spellings as owners write them, in English and Amharic.
 */
const CITIES = [
  "Addis Ababa", "Addis Abeba", "Finfinne", "አዲስ አበባ",
  "Adama", "Nazret", "Nazareth", "አዳማ", "ናዝሬት",
  "Hawassa", "Awassa", "ሀዋሳ", "ሐዋሳ", "አዋሳ",
  "Bahir Dar", "Bahirdar", "Bahr Dar", "ባሕር ዳር", "ባህር ዳር", "ባህርዳር",
  "Gondar", "Gonder", "ጎንደር",
  "Mekelle", "Mekele", "Mek'ele", "መቐለ", "መቀሌ",
  "Dire Dawa", "Diredawa", "ድሬ ዳዋ", "ድሬዳዋ",
  "Jimma", "ጅማ",
  "Dessie", "Dese", "ደሴ",
  "Harar", "ሐረር", "ሀረር",
  "Bishoftu", "Debre Zeit", "ቢሾፍቱ", "ደብረ ዘይት",
  "Arba Minch", "አርባ ምንጭ",
  "Shashamane", "Shashemene", "ሻሸመኔ",
  "Hosaena", "Hossana", "ሆሳዕና",
  "Wolaita Sodo", "Sodo", "ወላይታ ሶዶ", "ሶዶ",
  "Debre Markos", "ደብረ ማርቆስ",
  "Debre Birhan", "Debre Berhan", "ደብረ ብርሃን",
  "Debre Tabor", "ደብረ ታቦር",
  "Nekemte", "ነቀምቴ",
  "Jijiga", "ጅግጅጋ",
  "Dilla", "ዲላ",
  "Assosa", "Asosa", "አሶሳ",
  "Gambela", "Gambella", "ጋምቤላ",
  "Semera", "ሰመራ",
  "Axum", "Aksum", "አክሱም",
  "Lalibela", "ላሊበላ",
  "Adigrat", "አዲግራት",
  "Shire", "ሽሬ",
  "Sebeta", "ሰበታ",
  "Burayu", "ቡራዩ",
  "Sululta", "ሱሉልታ",
  "Legetafo", "Legatafo", "ለገጣፎ",
  "Holeta", "ሆለታ",
  "Ambo", "አምቦ",
  "Woliso", "Weliso", "ወሊሶ",
  "Butajira", "ቡታጅራ",
  "Asella", "Assela", "አሰላ",
  "Batu", "Ziway", "ባቱ", "ዝዋይ",
  "Robe", "ሮቤ",
  "Goba", "ጎባ",
  "Mizan Teferi", "Mizan", "ሚዛን ተፈሪ", "ሚዛን",
  "Bonga", "ቦንጋ",
  "Weldiya", "Woldia", "ወልዲያ",
  "Kombolcha", "ኮምቦልቻ",
  "Debre Markos", "Bale Robe", "ባሌ ሮቤ",
];

const ADDIS = new Set(["addis ababa", "addis abeba", "finfinne", "አዲስ አበባ"]);

const ADDIS_AREAS = [
  "Bole", "ቦሌ", "Kirkos", "ቂርቆስ", "Arada", "አራዳ", "Yeka", "የካ", "Lideta", "ልደታ", "Gulele", "ጉለሌ",
  "Kolfe Keranio", "Kolfe", "ኮልፌ ቀራንዮ", "ኮልፌ", "Nifas Silk-Lafto", "Nifas Silk Lafto", "Nifas Silk", "ንፋስ ስልክ ላፍቶ", "ንፋስ ስልክ",
  "Akaki Kaliti", "Akaky Kaliti", "Akaki", "አቃቂ ቃሊቲ", "አቃቂ", "Addis Ketema", "አዲስ ከተማ", "Lemi Kura", "ለሚ ኩራ",
  "Piassa", "Piazza", "ፒያሳ", "Merkato", "Mercato", "መርካቶ", "Kazanchis", "ካዛንቺስ", "Megenagna", "መገናኛ",
  "CMC", "ሲኤምሲ", "Sarbet", "ሳር ቤት", "ሳርቤት", "Mexico", "ሜክሲኮ", "Gerji", "ገርጂ", "Ayat", "አያት", "Summit", "ሰሚት",
  "Lebu", "ለቡ", "Jemo", "ጀሞ", "Kality", "Kaliti", "ቃሊቲ", "Saris", "ሳሪስ", "Gotera", "ጎተራ", "Haya Hulet", "ሃያ ሁለት",
  "Arat Kilo", "አራት ኪሎ", "Sidist Kilo", "ስድስት ኪሎ", "Shiro Meda", "ሽሮ ሜዳ", "Bole Bulbula", "ቦሌ ቡልቡላ",
  "Bole Arabsa", "ቦሌ አራብሳ", "Kotebe", "ኮተቤ", "Tor Hailoch", "ጦር ኃይሎች", "Lancha", "ላንቻ", "Olympia", "ኦሎምፒያ",
  "Wollo Sefer", "ወሎ ሰፈር", "Kera", "ቄራ", "Gofa", "ጎፋ", "Hana Mariam", "ሃና ማርያም", "Old Airport", "Gurd Shola", "ጉርድ ሾላ",
  "Kebena", "ቀበና", "Bambis", "ባምቢስ", "Atlas", "አትላስ", "Hayat", "ሀያት", "Asko", "አስኮ", "Kolfe Atena Tera", "Wingate", "ዊንጌት",
];

const key = (s: string) => s.normalize("NFC").toLocaleLowerCase("en").replace(/\s+/g, " ").trim();
const CITY = new Set(CITIES.map(key));
const AREA = new Set(ADDIS_AREAS.map(key));
const COUNTRY = new Set(["ethiopia", "ኢትዮጵያ"]);

/**
 * The area of a business address, from its own words: the town (its last part, after any
 * "Ethiopia"), and for Addis Ababa the area before it when it is a known one ("…, near Edna
 * Mall, Bole, Addis Ababa" → "Bole, Addis Ababa"). Null when the town isn't a known one.
 */
export function placeOf(address: string | undefined): string | null {
  const parts = (address ?? "")
    .split(/[,،፣፤;\n]/)
    .map((x) => x.replace(/\s+/g, " ").trim())
    .filter(Boolean);
  if (parts.length && COUNTRY.has(key(parts.at(-1)!))) parts.pop();
  const city = parts.at(-1);
  if (!city || !CITY.has(key(city))) return null;
  const area = parts.at(-2);
  // Amharic joins with its own comma.
  const comma = /[ሀ-፿]/.test(city) ? "፣ " : ", ";
  return area && ADDIS.has(key(city)) && AREA.has(key(area)) ? `${area}${comma}${city}` : city;
}
