import type { subscriptionEn } from "./subscription-en";

/** The page a site's email-list links open (confirm, unsubscribe). Needs the native-speaker review. */
export const subscriptionAm: Record<keyof typeof subscriptionEn, string> = {
  metaTitle: "ምዝገባዎ",
  confirmTitle: "ምዝገባዎን ያረጋግጡ",
  confirmBody: "ከ{site} ዜና በኢሜይል ({email}) ለማግኘት ቁልፉን ይጫኑ።",
  confirmBodyPlain: "ከዚህ ድረ-ገጽ ዜና በኢሜይል ({email}) ለማግኘት ቁልፉን ይጫኑ።",
  confirmButton: "አዎ፣ መዝግቡኝ",
  confirmIgnore: "አልተመዘገቡም? ይህን ገጽ ይዝጉ፤ ምንም አይፈጠርም።",
  leaveTitle: "ምዝገባ ያቁሙ",
  leaveBody: "{email}ን ከ{site} ዝርዝር ለማውጣት ቁልፉን ይጫኑ።",
  leaveBodyPlain: "{email}ን ከዚህ ድረ-ገጽ ዝርዝር ለማውጣት ቁልፉን ይጫኑ።",
  leaveButton: "ከዝርዝሩ አውጡኝ",
  confirmedTitle: "ተመዝግበዋል",
  confirmed: "እናመሰግናለን! ከ{site} ዜና ይደርስዎታል። በላክንልዎ ኢሜይል ውስጥ ባለው ሊንክ በማንኛውም ጊዜ ኢሜይልዎን ከዝርዝሩ ማውጣት ይችላሉ።",
  confirmedPlain: "እናመሰግናለን! ከዚህ ድረ-ገጽ ዜና ይደርስዎታል። በላክንልዎ ኢሜይል ውስጥ ባለው ሊንክ በማንኛውም ጊዜ ኢሜይልዎን ከዝርዝሩ ማውጣት ይችላሉ።",
  leftTitle: "ምዝገባዎ ቆሟል",
  left: "ኢሜይልዎን ከ{site} ዝርዝር አውጥተናል። {site} ኢሜይልዎን አስቀድሞ ይዞ ከሆነ እንዲያስወግዱት ይጠይቋቸው።",
  leftPlain: "ኢሜይልዎን ከዚህ ድረ-ገጽ ዝርዝር አውጥተናል። ድረ-ገጹ ኢሜይልዎን አስቀድሞ ይዞ ከሆነ እንዲያስወግዱት ይጠይቋቸው።",
  deadTitle: "ይህ ሊንክ ከእንግዲህ አይሠራም",
  deadConfirm: "አስቀድመው ካረጋገጡ በዝርዝሩ ላይ ነዎት። ካልሆነ በድረ-ገጹ ላይ እንደገና ይመዝገቡ።",
  deadLeave: "ይህ አድራሻ አስቀድሞ ከዝርዝሩ ወጥቷል።",
  tooManyTitle: "እባክዎ ትንሽ ይጠብቁ",
  tooMany: "ከአውታረ መረብዎ ብዙ ሙከራዎች ተደርገዋል። እባክዎ ከአንድ ደቂቃ በኋላ እንደገና ይሞክሩ።",
  backTo: "ወደ {site} ይመለሱ",
  footnote: "የዚህን ድረ-ገጽ ዝርዝር ጎጆላይን ያስተናግዳል። ኢሜይልዎን ለዚህ ዝርዝር ብቻ እንጠቀማለን።",
};
