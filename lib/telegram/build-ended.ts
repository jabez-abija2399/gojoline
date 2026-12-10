import type { EntitlementsResolver } from "@/lib/billing/entitlements";
import type { BuilderEvent } from "@/lib/builder/service";
import { escapeHtml, type TelegramClient } from "./client";
import { botText, fill } from "./messages";
import type { TelegramStore } from "./store";

export interface BuildEndedDeps {
  store: TelegramStore;
  client: TelegramClient;
  entitlements: EntitlementsResolver;
  /** The builder's own address, without a trailing slash. */
  appUrl: string;
}

/** What the last event of a run says happened: a saved version, a run that changed nothing, or neither (nothing ran). */
/** A done run with no version is a reply (a question or an answer), not a failure; a failed run ends with an error. */
export function buildOutcome(event: BuilderEvent | null): { kind: "ready"; version: number } | { kind: "reply" } | { kind: "failed" } | null {
  if (event?.type === "done") return event.message.versionNumber ? { kind: "ready", version: event.message.versionNumber } : event.message.status === "failed" ? { kind: "failed" } : { kind: "reply" };
  if (event?.type === "error" && event.code === "failed") return { kind: "failed" };
  // Asked first, busy, no changes left, blocked, paused: nothing ran in the background.
  return null;
}

/**
 * The owner left the page while their change was still being made: tell them on Telegram how it
 * ended, with a link back. Only for a linked chat on a plan with Telegram alerts (the same rule as
 * form answers). Never throws: the change itself is already saved.
 */
export async function tellBuildEnded(deps: BuildEndedDeps, input: { ownerId: string; projectId: string; siteName: string; last: BuilderEvent | null }): Promise<boolean> {
  const outcome = buildOutcome(input.last);
  if (!outcome) return false;
  try {
    const [link, plan] = await Promise.all([deps.store.byUser(input.ownerId), deps.entitlements(input.ownerId)]);
    if (!link || !plan.telegramNotify) return false;
    const text = botText[link.locale];
    const href = `${deps.appUrl}/${link.locale}/build/${input.projectId}`;
    const site = input.siteName ? (link.locale === "am" ? `«${input.siteName}»` : `“${input.siteName}”`) : text.yourSite;
    const values = { site: escapeHtml(site), link: escapeHtml(href) };
    const html = outcome.kind === "ready" ? fill(text.buildReady, { ...values, n: String(outcome.version) }) : fill(outcome.kind === "reply" ? text.buildReply : text.buildFailed, values);
    await deps.client.sendMessage(link.chatId, html);
    return true;
  } catch {
    return false;
  }
}
