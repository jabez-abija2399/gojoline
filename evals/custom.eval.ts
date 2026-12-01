/**
 * Custom sections (pilot): the real model writes a section for requests no standard section
 * fits, and each try goes through the real checks and a real build of the template (a copy in a
 * temp folder, `npm run build`). Records first-try passes, tries and cost per section.
 *   npx vitest run --config vitest.evals.config.mts evals/custom.eval.ts --silent=false
 * Needs templates/site/node_modules (npm ci there). Costs real money (roughly $0.10–0.40 per case).
 */
import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync, existsSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import type { BuildResult, Workspace } from "@/lib/agent/workspace";
import { MemoryCustomSectionLog } from "@/lib/custom-section/log";
import { writeCustomSection } from "@/lib/custom-section/write";
import { AnthropicLLMProvider } from "@/lib/providers/llm/anthropic";
import { DEFAULT_MODEL, formatUsd } from "@/lib/providers/llm/pricing";
import { MemoryUsageLogger } from "@/lib/providers/llm/usage-log";

const key = process.env.SAYSITE_ANTHROPIC_API_KEY;
const TEMPLATE = new URL("../templates/site/", import.meta.url).pathname;

/** The template in a temp folder (its packages linked), built for real. */
class LocalWorkspace implements Workspace {
  constructor(readonly dir: string) {}
  static create(preset: string, languages: ("en" | "am")[]) {
    const dir = mkdtempSync(join(tmpdir(), "gojo-custom-"));
    cpSync(TEMPLATE, dir, { recursive: true, filter: (src) => !/\/(node_modules|dist|dist-ssr|test)(\/|$)/.test(src.slice(TEMPLATE.length - 1)) });
    symlinkSync(join(TEMPLATE, "node_modules"), join(dir, "node_modules"));
    const site = JSON.parse(readFileSync(join(TEMPLATE, "presets", `${preset}.json`), "utf8")) as { languages: string[] };
    site.languages = languages;
    writeFileSync(join(dir, "src", "site.json"), JSON.stringify(site, null, 2));
    return new LocalWorkspace(dir);
  }
  async readFile(path: string) {
    return existsSync(join(this.dir, path)) ? readFileSync(join(this.dir, path), "utf8") : null;
  }
  async writeFile(path: string, content: string) {
    mkdirSync(dirname(join(this.dir, path)), { recursive: true });
    writeFileSync(join(this.dir, path), content);
  }
  async deleteFile(path: string) {
    rmSync(join(this.dir, path), { force: true });
  }
  async listFiles() {
    return readdirSync(join(this.dir, "src"), { recursive: true }).map((f) => `src/${String(f)}`);
  }
  async runBuild(): Promise<BuildResult> {
    const started = Date.now();
    try {
      // A production build, as in the sandbox (vitest sets NODE_ENV=test, which would build React for development).
      const out = execFileSync("npm", ["run", "build", "--silent"], { cwd: this.dir, encoding: "utf8", stdio: "pipe", timeout: 300_000, env: { ...process.env, NODE_ENV: "production" } });
      return { ok: true, output: out.slice(-2000), durationMs: Date.now() - started };
    } catch (error) {
      const e = error as { stdout?: string; stderr?: string };
      return { ok: false, output: `${e.stdout ?? ""}\n${e.stderr ?? ""}`.trim().slice(-6000), durationMs: Date.now() - started };
    }
  }
}

const CASES: { name: string; preset: string; languages: ("en" | "am")[]; id: string; request: string }[] = [
  {
    name: "café strength picker (en+am)",
    preset: "cafe",
    languages: ["en", "am"],
    id: "strength-picker",
    request:
      "A coffee strength picker. Three buttons side by side: Mild / ለስላሳ, Medium / መካከለኛ, Strong / ጠንካራ (Medium chosen at first). Below them, the drink we recommend for the chosen strength: Mild → Macchiato / ማኪያቶ, 60 Birr, 'Soft, with steamed milk' / 'ለስላሳ፣ ከተፈላ ወተት ጋር'; Medium → Jebena buna / የጀበና ቡና, 40 Birr, 'Our everyday cup' / 'የዕለት ተዕለት ስኒያችን'; Strong → Espresso / ኤስፕሬሶ, 50 Birr, 'Short and bold' / 'አጭርና ጠንካራ'. Heading 'Find your cup' / 'የእርስዎን ስኒ ያግኙ'.",
  },
  {
    name: "boutique size guide with cm/inch toggle (en)",
    preset: "boutique",
    languages: ["en"],
    id: "size-guide",
    request:
      "A size guide table for our dresses: sizes S, M, L, XL with chest 84, 90, 96, 102 cm and waist 66, 72, 78, 84 cm. A toggle button switches all measures between centimetres and inches (1 inch = 2.54 cm, one decimal). Heading 'Size guide', a short line 'Measure over light clothing.' The toggle says 'Show inches' / 'Show centimetres'.",
  },
  {
    name: "clinic visit checklist (am)",
    preset: "clinic",
    languages: ["am"],
    id: "visit-checklist",
    request:
      "A checklist of what to bring to your first visit that visitors can tick off (kept while they browse in this tab): 'የቀበሌ መታወቂያ', 'የቀድሞ የሕክምና ማስረጃዎች', 'የሚወስዷቸው መድኃኒቶች ዝርዝር', 'የጤና መድን ካርድ ካለዎት'. Heading 'ለመጀመሪያ ጉብኝትዎ ይዘው ይምጡ'. Show how many of the 4 are ticked, e.g. '2 / 4'. A button 'ቀጠሮ ያስይዙ' to the booking form if the site has one.",
  },
  {
    name: "school fee calculator (en+am)",
    preset: "school",
    languages: ["en", "am"],
    id: "fee-calculator",
    request:
      "A fee calculator for parents. Choose the level with buttons: KG (3,500 Birr a term), Primary (4,800 Birr a term), Secondary (6,200 Birr a term). Choose the number of children with − and + buttons (1 to 5). Siblings: the second child and each after it get 10% off. Show the total per term in Birr, and a line 'Fees are per term; books and uniform are extra.' Heading 'What will it cost?' / 'ክፍያው ስንት ነው?'. Write the Amharic for every label yourself.",
  },
  {
    name: "tour itinerary flip-through (en)",
    preset: "tours",
    languages: ["en"],
    id: "itinerary",
    request:
      "A day-by-day itinerary for our 4-day Simien Mountains trek that visitors flip through with Previous and Next buttons and small day dots: Day 1 'Debark to Sankaber' (drive and a 3-hour walk along the escarpment), Day 2 'Sankaber to Geech' (Jinbar waterfall, gelada baboons), Day 3 'Geech to Chennek' (Imet Gogo viewpoint, 3,926 m), Day 4 'Chennek to Debark' (Bwahit pass, drive back). Use the photo /stock/tours-hero-simien-ridge.webp for day 1 if it exists in the library, otherwise drawings ('mountains'). A 'Book this trek' button to the booking form.",
  },
  {
    name: "salon price comparison (am)",
    preset: "salon",
    languages: ["am"],
    id: "hair-packages",
    request:
      "Three hair packages side by side (stacked on phones), the middle one marked 'ተወዳጅ' (popular): 'መሠረታዊ' 450 ብር (ማጠብ፣ ማድረቅ); 'ሙሉ' 900 ብር (ማጠብ፣ መቁረጥ፣ ማድረቅ፣ ማስዋብ); 'ልዩ' 1,500 ብር (ሙሉ ጥቅል እና የፀጉር ሕክምና). Each lists what it includes with ticks, and has a button 'ቀጠሮ ያስይዙ' to the booking form. Heading 'የፀጉር ጥቅሎች'.",
  },
];

describe.skipIf(!key)("custom sections", () => {
  it("writes, checks and builds each case; records tries and cost", async () => {
    const llm = new AnthropicLLMProvider(key!);
    const results: Record<string, unknown>[] = [];
    for (const c of CASES) {
      const ws = LocalWorkspace.create(c.preset, c.languages);
      const usage = new MemoryUsageLogger();
      const log = new MemoryCustomSectionLog();
      const started = Date.now();
      const r = await writeCustomSection({ llm, model: process.env.AGENT_MODEL || DEFAULT_MODEL, usage, log, context: { userId: "eval", projectId: "eval" } }, ws, { id: c.id, page: "/", request: c.request });
      const row = {
        case: c.name,
        outcome: r.outcome,
        tries: r.attempts,
        stages: log.attempts.map((a) => a.stage),
        cost: formatUsd(r.costNanoUsd),
        costNanoUsd: r.costNanoUsd,
        outputTokens: usage.records.map((u) => u.outputTokens),
        cacheRead: usage.records.map((u) => u.cacheReadTokens),
        codeBytes: log.attempts.at(-1)?.codeBytes,
        seconds: Math.round((Date.now() - started) / 1000),
        problems: log.attempts.filter((a) => !a.ok).map((a) => a.problems?.slice(0, 400)),
        dir: ws.dir,
      };
      if (r.outcome === "passed") {
        const assets = readdirSync(join(ws.dir, "dist", "assets"));
        Object.assign(row, { chunks: assets.filter((f) => f.startsWith("custom-")) });
        mkdirSync("evals/.runs/custom", { recursive: true });
        writeFileSync(`evals/.runs/custom/${c.id}.tsx`, (await ws.readFile(`src/custom/${c.id}.tsx`)) ?? "");
      }
      console.log(JSON.stringify(row, null, 2));
      results.push(row);
    }
    mkdirSync("evals/.runs", { recursive: true });
    writeFileSync("evals/.runs/custom.json", JSON.stringify(results, null, 2));
    expect(results.length).toBe(CASES.length);
  });
});
