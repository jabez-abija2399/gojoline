/** Phone numbers and long digit runs (account numbers, codes): a review is no place to post them; the contact field is private. */
export const NUMBERS = /(?:\p{Nd}[\s\-().+]*){6,}/u;
/** Words written like page markup: they are always shown as text, but no review or reply needs them. */
export const MARKUP_WORDS = /\b(?:itemprop|itemtype|itemscope|typeof|property|vocab)\s*=/i;
