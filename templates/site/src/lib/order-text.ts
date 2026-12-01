import type { Lang } from "./types";

/**
 * Words for the Add buttons, the basket pill and the status line. Only sites that take orders
 * include them (scripts/only-used-styles.ts swaps the basket out for the others).
 */
const words = {
  en: {
    add: "Add",
    addItem: "{add} {item} to your order",
    addedItem: "{item} added",
    removedItem: "{item} removed",
    soldOutRemoved: "{item} is sold out and was taken out of your order",
    orderEmptyShort: "Your order is empty",
    viewOrder: "View order",
    itemsInOrder: "{n} items",
    oneItem: "1 item",
    less: "One less {item}",
    more: "One more {item}",
  },
  am: {
    add: "ይጨምሩ",
    addItem: "{add}፦ {item}",
    addedItem: "{item} ተጨምሯል",
    removedItem: "{item} ወጥቷል",
    soldOutRemoved: "{item} አልቋል፤ ከትዕዛዝዎ ወጥቷል",
    orderEmptyShort: "ትዕዛዝዎ ባዶ ነው",
    viewOrder: "ትዕዛዙን ይመልከቱ",
    itemsInOrder: "በትዕዛዙ ውስጥ {n}",
    oneItem: "በትዕዛዙ ውስጥ 1",
    less: "አንድ {item} ይቀንሱ",
    more: "አንድ {item} ይጨምሩ",
  },
} as const;

export type OrderWord = keyof (typeof words)["en"];

export function orderText(key: OrderWord, lang: Lang): string {
  return words[lang][key];
}
