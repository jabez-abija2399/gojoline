import type { Locale } from "@/lib/i18n/config";

/** The public components page (/[lang]/components) and its footer link. */
export const componentsPage: Record<Locale, {
  link: string;
  title: string;
  metaDescription: string;
  eyebrow: string;
  intro: string;
  how: string;
  licence: string;
  install: string;
  copy: string;
  copied: string;
  example: string;
  items: Record<"ethiopian-date" | "pay-transfer" | "telegram-order", { title: string; body: string }>;
}> = {
  en: {
    link: "Components for developers",
    title: "Components for Ethiopian websites",
    metaDescription: "Free React components for Ethiopian websites: Ethiopian calendar dates, telebirr and bank transfer, orders on Telegram. Install with one command.",
    eyebrow: "Free and open",
    intro: "The pieces every Gojoline site is built from, free for any React project. Ethiopian dates that are always right, paying by telebirr or bank transfer, and orders sent on Telegram, in English and Amharic.",
    how: "Each one installs with one command into a project that uses shadcn/ui (React and Tailwind). The code is copied into your project: change anything you like.",
    licence: "MIT licence. Made in Addis Ababa by Gojoline.",
    install: "Install",
    copy: "Copy",
    copied: "Copied",
    example: "Example",
    items: {
      "ethiopian-date": { title: "Ethiopian date", body: "Ethiopian calendar dates, exact on every computer, with Amharic month names and the Gregorian date beside them if you like." },
      "pay-transfer": { title: "Pay by transfer", body: "telebirr and bank accounts with a one-tap copy button and a link to send the receipt on Telegram." },
      "telegram-order": { title: "Order on Telegram", body: "Writes the order out, with an exact total in Birr, and opens the shop's Telegram chat with it ready to send." },
    },
  },
  am: {
    link: "ለገንቢዎች የተዘጋጁ ክፍሎች",
    title: "ለኢትዮጵያ ድረ-ገጾች የተዘጋጁ ክፍሎች",
    metaDescription: "ለኢትዮጵያ ድረ-ገጾች ነጻ የReact ክፍሎች፦ የኢትዮጵያ ቀን አቆጣጠር፣ በቴሌብርና በባንክ ክፍያ፣ በቴሌግራም ትዕዛዝ። በአንድ ትዕዛዝ ይጫኑ።",
    eyebrow: "ነጻና ክፍት",
    intro: "እያንዳንዱ የGojoline ድረ-ገጽ የሚሠራባቸው ክፍሎች፣ ለማንኛውም የReact ፕሮጀክት በነጻ። ሁልጊዜ ትክክል የሆኑ የኢትዮጵያ ቀኖች፣ በቴሌብር ወይም በባንክ ክፍያ፣ በቴሌግራም የሚላኩ ትዕዛዞች፣ በእንግሊዝኛና በአማርኛ።",
    how: "እያንዳንዳቸው shadcn/ui (React እና Tailwind) በሚጠቀም ፕሮጀክት ውስጥ በአንድ ትዕዛዝ ይጫናሉ። ኮዱ ወደ ፕሮጀክትዎ ይገለበጣል፤ የፈለጉትን ይቀይሩ።",
    licence: "የMIT ፈቃድ። በአዲስ አበባ በGojoline የተሠራ።",
    install: "ጫን",
    copy: "ቅዳ",
    copied: "ተቀድቷል",
    example: "ምሳሌ",
    items: {
      "ethiopian-date": { title: "የኢትዮጵያ ቀን", body: "በማንኛውም ኮምፒውተር ላይ ትክክል የሆኑ የኢትዮጵያ ቀኖች፣ በአማርኛ የወር ስሞች፣ ከፈለጉ የፈረንጆቹ ቀን ጎን ለጎን።" },
      "pay-transfer": { title: "በዝውውር ክፍያ", body: "የቴሌብርና የባንክ ሂሳቦች በአንድ ንክኪ የሚቀዱ፣ ደረሰኙን በቴሌግራም ለመላክ ሊንክ ያላቸው።" },
      "telegram-order": { title: "በቴሌግራም ማዘዝ", body: "ትዕዛዙን ከትክክለኛ ጠቅላላ ዋጋ (በብር) ጋር ጽፎ፣ የሱቁን የቴሌግራም ውይይት ለመላክ ዝግጁ አድርጎ ይከፍታል።" },
    },
  },
};
