"use client";

import { Send } from "lucide-react";
import { orderLinks, orderMessage, validLines, type OrderLine } from "@/registry/gojoline/lib/telegram-order";
import { cn } from "@/lib/utils";

/**
 * "Send order on Telegram": opens the shop's Telegram chat with the order written out, so the
 * buyer only taps Send. Nothing is stored; the shop answers in the chat. Hidden when the basket
 * is empty or the username isn't valid.
 */
export function TelegramOrderButton({ lines, shop, telegram, lang = "en", note, className, label }: { lines: OrderLine[]; shop: string; telegram: string; lang?: "am" | "en"; note?: string; className?: string; label?: string }) {
  if (validLines(lines).length === 0) return null;
  const href = orderLinks(orderMessage(lines, { shop, lang, note }), { telegram }).telegram;
  if (!href) return null;
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={cn("inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-[#1b6fa8] px-5 font-semibold text-white transition-colors hover:bg-[#165d8c] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2", className)}>
      <Send aria-hidden="true" className="size-4" />
      {label ?? (lang === "am" ? "ትዕዛዙን በቴሌግራም ይላኩ" : "Send order on Telegram")}
    </a>
  );
}
