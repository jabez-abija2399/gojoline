/** "Get customers": the steps that bring the first visitors, in the order they usually pay off. */
export const GROW_STEPS = ["google", "telegram", "whatsapp", "customers", "social", "qr"] as const;
export type GrowStep = (typeof GROW_STEPS)[number];

/** Visitor goals in the last 14 days: the next one up is what the tab cheers towards. */
const GOALS = [10, 50, 100, 250, 500, 1000];

export function visitorGoal(visitors: number): { goal: number; share: number } {
  const goal = GOALS.find((g) => visitors < g) ?? Math.ceil((visitors + 1) / 1000) * 1000;
  return { goal, share: Math.min(1, visitors / goal) };
}

/** The message owners send to their customers: short, warm, with the link last so it previews. */
export function readyMessage(lang: "en" | "am", name: string, link: string, ordering: boolean): string {
  if (lang === "am") {
    return ordering
      ? `ሰላም! ${name} አሁን የራሱ ድረ-ገጽ አለው። ምን እንደምናቀርብ ይመልከቱ፤ በቴሌግራም በቀጥታ ማዘዝም ይችላሉ፦ ${link}`
      : `ሰላም! ${name} አሁን የራሱ ድረ-ገጽ አለው። ምን እንደምናቀርብ ይመልከቱ እና በቀላሉ ያግኙን፦ ${link}`;
  }
  return ordering ? `Hello! ${name} now has its own website. See what we offer and order straight on Telegram: ${link}` : `Hello! ${name} now has its own website. See what we offer and reach us easily: ${link}`;
}

/** Google search for the site's own pages: shows whether Google has found it yet. */
export function googleCheck(href: string): string {
  const host = new URL(href).host;
  return `https://www.google.com/search?q=${encodeURIComponent(`site:${host}`)}`;
}
