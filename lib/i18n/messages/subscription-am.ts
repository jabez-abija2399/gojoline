import type { subscriptionEn } from "./subscription-en";

/** The page a site's email-list links open (confirm, unsubscribe). Needs the native-speaker review. */
export const subscriptionAm: Record<keyof typeof subscriptionEn, string> = {
  metaTitle: "ምዝገባዎ",
  confirmTitle: "ምዝገባዎን ያረጋግጡ",
  confirmBody: "ከ{site} ዜና በኢሜይል ለማግኘት ቁልፉን ይጫኑ። በኢሜይሎቻቸው ወይም እኛ በላክንልዎ ኢሜይል ውስጥ ባለው ሊንክ በማንኛውም ጊዜ ማቆም ይችላሉ።",
  confirmButton: "አዎ፣ መዝግቡኝ",
  leaveTitle: "ምዝገባ ያቁሙ",
  leaveBody: "ኢሜይልዎን ከ{site} ዝርዝር ለማውጣት ቁልፉን ይጫኑ።",
  leaveButton: "ከዝርዝሩ አውጡኝ",
  confirmedTitle: "ተመዝግበዋል",
  confirmed: "እናመሰግናለን! ከ{site} ዜና ይደርስዎታል።",
  leftTitle: "ምዝገባዎ ቆሟል",
  left: "ኢሜይልዎ ከ{site} ዝርዝር ወጥቷል። ከዚህ በኋላ በጎጆላይን በኩል ዜና አይደርስዎትም።",
  deadTitle: "ይህ ሊንክ ከእንግዲህ አይሠራም",
  dead: "አስቀድሞ ተጠቅመውበታል ወይም ከ7 ቀን በላይ ሆኖታል። ለመመዝገብ በድረ-ገጹ ላይ ያለውን ቅጽ እንደገና ይሙሉ።",
  tooManyTitle: "እባክዎ ትንሽ ይጠብቁ",
  tooMany: "ከአውታረ መረብዎ ብዙ ሙከራዎች ተደርገዋል። እባክዎ ከአንድ ደቂቃ በኋላ እንደገና ይሞክሩ።",
  aSite: "ይህ ድረ-ገጽ",
  footnote: "የዚህን ድረ-ገጽ ዝርዝር ጎጆላይን ያስተናግዳል። ኢሜይልዎን ለዚህ ዝርዝር ብቻ እንጠቀማለን።",
};
