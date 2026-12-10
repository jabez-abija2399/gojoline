"use client";

import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { Check, ChevronRight, Copy, ExternalLink, MessageCircle, QrCode, Send, Share2 } from "lucide-react";
import type { Messages } from "@/lib/i18n";
import { format } from "@/lib/i18n/format";
import { ownerOpen, shareLinks } from "@/lib/dashboard/share";

// The QR code library and the poster drawing load only when the owner opens "Print a QR code".
const QrPanel = dynamic(() => import("@/components/dashboard/qr-panel").then((m) => m.QrPanel), { ssr: false });

type D = Messages["dashboard"];
/** The dashboard's own share and QR words, so both places say the same thing. */
export type LiveShareText = Pick<D, "shareTelegram" | "shareWhatsApp" | "shareMessage" | "qrBody" | "qrAlt" | "qrMaking" | "loadError" | "qrDownload" | "newTab"> & {
  /** "Scan to visit" in both languages, for the printed poster. */
  scan: string[];
};

interface Props {
  t: Messages["builder"];
  share: LiveShareText;
  url: string;
  siteName: string;
}

const big = "inline-flex min-h-12 items-center justify-center gap-2 whitespace-nowrap rounded-xl px-3 font-semibold";
const quiet = `${big} border border-line bg-white text-ink hover:bg-sunken`;

/** Right after publishing (under the "Your site is live!" heading): the address, big, and the ways to tell customers. */
export function LiveMoment({ t, share, url, siteName }: Props) {
  const [copy, setCopy] = useState<"idle" | "copied" | "manual">("idle");
  const [qr, setQr] = useState(false);
  const addressRef = useRef<HTMLParagraphElement>(null);
  const host = url.replace(/^https:\/\//, "").replace(/\/$/, "");
  const name = siteName || host;
  const message = format(share.shareMessage, { name });
  const links = shareLinks(url, message);
  const canShare = typeof navigator !== "undefined" && typeof navigator.share === "function";
  useEffect(() => {
    if (copy !== "copied") return;
    const id = window.setTimeout(() => setCopy("idle"), 2500);
    return () => window.clearTimeout(id);
  }, [copy]);
  const shareOn = (app: string) => `${format(t.liveShareOn, { app })} ${share.newTab}`;
  return (
    <div className="flex flex-col gap-5">
      {/* The address, big enough to read out or copy by hand. */}
      <div className="flex flex-col gap-2 rounded-2xl border border-line bg-paper p-4">
        <p ref={addressRef} dir="ltr" className="text-center text-[22px] font-semibold [overflow-wrap:anywhere] sm:text-[28px]">{host}</p>
        <div className="flex flex-wrap justify-center gap-x-4">
          <button
            type="button"
            onClick={async () => {
              const ok = await (navigator.clipboard?.writeText(url).then(() => true, () => false) ?? false);
              if (!ok && addressRef.current) window.getSelection()?.selectAllChildren(addressRef.current);
              setCopy(ok ? "copied" : "manual");
            }}
            className="inline-flex min-h-11 items-center gap-2 px-1 font-semibold text-ink underline underline-offset-4"
          >
            {copy === "copied" ? <Check aria-hidden="true" className="size-4 text-lagoon" /> : <Copy aria-hidden="true" className="size-4" />}
            {copy === "copied" ? t.publishedCopied : t.publishedCopy}
          </button>
          <a href={ownerOpen(url)} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-2 px-1 font-semibold text-ink underline underline-offset-4">
            <ExternalLink aria-hidden="true" className="size-4" />
            {t.publishedOpen}
            <span className="sr-only"> {share.newTab}</span>
          </a>
        </div>
        {/* Some in-app browsers refuse the clipboard: the address is selected, and the owner is told how. */}
        <p role="status" className={copy === "manual" ? "text-center text-sm text-ink-muted" : "sr-only"}>
          {copy === "copied" ? t.publishedCopied : copy === "manual" ? t.liveCopyHint : ""}
        </p>
      </div>

      {/* Telegram first and widest: it is where Ethiopian customers are. The one coral action on this screen. */}
      <section aria-labelledby="live-share-title" className="flex flex-col gap-2">
        <h3 id="live-share-title" className="font-semibold">{t.liveShareTitle}</h3>
        <div className="grid grid-cols-2 gap-2">
          <a href={links.telegram} target="_blank" rel="noopener noreferrer" aria-label={shareOn(share.shareTelegram)} className={`${big} col-span-2 bg-coral text-on-coral hover:bg-coral-hover`}>
            <Send aria-hidden="true" className="size-5" />
            {share.shareTelegram}
          </a>
          <a href={links.whatsapp} target="_blank" rel="noopener noreferrer" aria-label={shareOn(share.shareWhatsApp)} className={`${quiet} ${canShare ? "" : "col-span-2"}`}>
            <MessageCircle aria-hidden="true" className="size-5" />
            {share.shareWhatsApp}
          </a>
          {canShare && (
            <button type="button" onClick={() => navigator.share({ title: name, text: message, url }).catch(() => undefined)} className={quiet}>
              <Share2 aria-hidden="true" className="size-5" />
              {t.liveShareMore}
            </button>
          )}
        </div>
      </section>

      {/* A printed code for the door or the menu: opened on request, so its library loads only then. */}
      <details
        className="group rounded-2xl border border-line"
        onToggle={(e) => {
          if ((e.currentTarget as HTMLDetailsElement).open) setQr(true);
        }}
      >
        <summary className="flex min-h-12 cursor-pointer list-none items-center gap-3 px-4 font-semibold [&::-webkit-details-marker]:hidden">
          <QrCode aria-hidden="true" className="size-5 shrink-0" />
          {t.liveQr}
          <ChevronRight aria-hidden="true" className="ms-auto size-5 shrink-0 text-ink-muted transition-transform group-open:rotate-90" />
        </summary>
        <div className="border-t border-line p-4">{qr && <QrPanel t={share} href={url} text={host} siteName={name} scan={share.scan} />}</div>
      </details>
    </div>
  );
}
