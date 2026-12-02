// Builds the site once with the sample custom section (test/fixtures/custom-sample.tsx) on the
// cafe preset in English and Amharic, and prints the sizes CI checks. Leaves src/ as it was.
// Usage: node scripts/try-custom.mjs
import { execSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { budgetFor } from "./check-first-load.mjs";

const site = readFileSync("src/site.json", "utf8");
const cafe = JSON.parse(readFileSync("presets/cafe.json", "utf8"));
cafe.languages = ["en", "am"];
const say = (en, am) => ({ en, am });
cafe.pages[0].sections.splice(1, 0, {
  type: "custom",
  id: "roast-steps",
  name: "Roast steps",
  content: {
    heading: say("From bean to cup", "ከፍሬ እስከ ስኒ"),
    intro: say("How we roast every morning", "በየማለዳው እንዴት እንደምንቆላ"),
    steps: [
      { title: say("Pick", "መልቀም"), body: say("Ripe cherries only", "የበሰሉ ፍሬዎች ብቻ") },
      { title: say("Roast", "መቁላት"), body: say("Slowly, by hand", "ቀስ ብሎ፣ በእጅ") },
      { title: say("Brew", "ማፍላት"), body: say("In a clay jebena", "በሸክላ ጀበና") },
    ],
    price: { amountMinor: 15000, currency: "ETB" },
    more: say("Show all steps", "ሁሉንም ደረጃዎች አሳይ"),
    less: say("Show fewer", "ጥቂት አሳይ"),
    book: say("Book a tasting", "ቅምሻ ያስይዙ"),
    priceNote: say("Slowly roasted", "ቀስ ብሎ የተቆላ"),
    menu: { label: say("Our menu", "ምናሌያችን"), href: "/menu" },
  },
  fallback: { type: "steps", heading: say("From bean to cup", "ከፍሬ እስከ ስኒ"), items: [{ title: say("Pick", "መልቀም") }, { title: say("Roast", "መቁላት") }] },
});
mkdirSync("src/custom", { recursive: true });
writeFileSync("src/custom/roast-steps.tsx", readFileSync("test/fixtures/custom-sample.tsx", "utf8").replaceAll('"../../src/custom-api"', '"../custom-api"'));
writeFileSync("src/site.json", JSON.stringify(cafe, null, 2));
try {
  // Publish-time settings reach the pages although the prerender runs with an empty environment.
  execSync("npm run build --silent", { stdio: "inherit", env: { ...process.env, VITE_SITE_URL: "https://try.example" } });
  const assets = readdirSync("dist/assets");
  const gz = (f) => gzipSync(readFileSync(`dist/assets/${f}`), { level: 9 }).length;
  const index = assets.filter((f) => /^index-.*\.js$/.test(f)).reduce((n, f) => n + gz(f), 0);
  const custom = assets.filter((f) => /^custom-.*\.js$/.test(f));
  console.log(`index JS gzip: ${index} bytes`);
  for (const f of custom) console.log(`${f} gzip: ${gz(f)} bytes`);
  const en = readFileSync("dist/index.html", "utf8");
  const am = readFileSync("dist/am/index.html", "utf8");
  if (!en.includes("From bean to cup") || !am.includes("ከፍሬ እስከ ስኒ")) throw new Error("custom section missing from the prerendered pages");
  if (!en.includes('<link rel="canonical" href="https://try.example/">')) throw new Error("publish settings (VITE_*) missing from the prerendered page");
  if (!/<link rel="modulepreload" crossorigin href="\/assets\/custom-roast-steps-[\w-]{8}\.js">/.test(en)) throw new Error("no modulepreload for the custom chunk");
  if (custom.length !== 1 || index > budgetFor(JSON.parse(readFileSync("first-load.json", "utf8"))).budget) throw new Error("custom section not in its own chunk, or index over budget");
  console.log("custom section prerendered in en and am, in its own chunk");
} finally {
  writeFileSync("src/site.json", site);
  rmSync("src/custom/roast-steps.tsx");
  if (existsSync("src/custom") && readdirSync("src/custom").length === 0) rmSync("src/custom", { recursive: true });
}
