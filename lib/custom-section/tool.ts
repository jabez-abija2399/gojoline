import { z } from "zod";
import type { ExtraTool, ToolOutcome } from "@/lib/agent/tools";
import { CUSTOM_ID } from "@/templates/site/src/sections/registry";
import { TRY_NEEDS_MS, writeCustomSection, type CustomWriteDeps } from "./write";

export const CUSTOM_TOOL = "write_custom_section";

/**
 * Below this much budget left, no custom section is started: one try (code, content and a
 * fallback, with thinking) costs about this much on the default model.
 */
export const MIN_BUDGET_NANO_USD = 60_000_000;

const input = z
  .object({
    id: z.string().regex(CUSTOM_ID, "id: lowercase letters, numbers, dashes (2 to 41 characters)").refine((v) => !["root", "main", "site-data"].includes(v), "This id is used by the page itself"),
    request: z.string().trim().min(20).max(3000),
    page: z.string().regex(/^\/([a-z0-9-]+(\/[a-z0-9-]+)*)?$/).default("/"),
    position: z.number().int().min(0).max(40).optional(),
  })
  .strict();

const json = z.toJSONSchema(input, { io: "input" }) as Record<string, unknown>;
delete json.$schema;

/** Part of the agent's tool list (cached with it), so its guidance is a stable prompt part. */
export const customToolDefinition = {
  name: CUSTOM_TOOL,
  description: [
    "Pilot: makes ONE section with its own code (call it a \"special section\" when you talk to the owner), for when NO section in the template guide can show what the owner asked for (for example an interactive size guide, a step-by-step tour with a toggle, a comparison the owner flips through). Always prefer standard sections: they are faster, cost less and are already tested.",
    "Write in `request` exactly what the section shows and does: every word in each site language (or the facts to write them from), any prices, and which photos to use (/images/... from the owner, /stock/... from the library). Another writer gets only this request and the site's languages, style and form ids.",
    "The tool writes the code and content, checks them and builds the site (up to 3 tries). Then it reports one of: added; a standard section added in its place; nothing changed. When it wasn't added as asked, tell the owner plainly.",
    "To change how an existing custom section looks or works, call it again with its id (and a full request). To change only its words, edit its `content` in site.json. Build the rest of your edits first: the tool needs a site that builds.",
  ].join(" "),
  input_schema: json as { type: "object"; [k: string]: unknown },
};

/** The tool for the builder agent, writing through `deps` (gate it per owner before offering it). */
/** The owner's request has 300 s in all: special sections must be done (or fall back) by this much after it started. */
export const DEADLINE_AFTER_START_MS = 240_000;

export function customSectionTool(deps: CustomWriteDeps & { startedAt?: number; now?: () => number }): ExtraTool {
  const now = deps.now ?? Date.now;
  const deadline = (deps.startedAt ?? now()) + DEADLINE_AFTER_START_MS;
  return {
    definition: customToolDefinition,
    async run(raw, ws, opts): Promise<ToolOutcome> {
      const parsed = input.safeParse(raw);
      if (!parsed.success) return { content: `Invalid input: ${parsed.error.issues.map((i) => `${i.path.join(".")} ${i.message}`).join("; ")}`, isError: true };
      if (opts.budgetLeftNanoUsd < MIN_BUDGET_NANO_USD) {
        return { content: "Not enough of this request's budget is left for a custom section. Use the closest standard section, and tell the owner they can ask for the special section in a new message.", isError: true };
      }
      if (now() > deadline - TRY_NEEDS_MS) {
        return { content: "Not enough time is left in this request for a special section. Use the closest standard section, and tell the owner they can ask for the special section in a new message.", isError: true };
      }
      const result = await writeCustomSection(deps, ws, { ...parsed.data, maxCostNanoUsd: opts.budgetLeftNanoUsd - MIN_BUDGET_NANO_USD / 2, signal: opts.signal, deadline, now });
      return {
        content: result.message,
        isError: result.outcome !== "passed",
        costNanoUsd: result.costNanoUsd,
        originals: result.originals,
        ...(result.build ? { build: result.build } : {}),
      };
    },
  };
}
