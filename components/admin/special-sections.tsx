import { format, type Messages } from "@/lib/i18n";
import type { CustomReview } from "@/lib/custom-section/review";
import { previewDocument } from "@/lib/custom-section/review-preview";
import { SpecialReviewForm } from "./special-review-form";

/**
 * Admin → Special sections: each waiting request with its rendered preview (en, am, in a sandboxed
 * frame: no scripts, no network), its code and its content, and Approve / Reject.
 */
export function SpecialSections({ t, lang, items, owners, dateFmt }: { t: Messages["admin"]; lang: string; items: CustomReview[]; owners: Map<string, string>; dateFmt: Intl.DateTimeFormat }) {
  const s = t.special;
  return (
    <section aria-labelledby="special-title" className="flex flex-col gap-3">
      <h2 id="special-title" className="text-base font-semibold">{s.title}</h2>
      <p className="text-ink-muted">{s.hint}</p>
      {items.length === 0 ? (
        <p className="text-ink-muted">{s.empty}</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {items.map((r) => (
            <li key={r.id} className="flex min-w-0 flex-col gap-3 rounded-xl border border-line bg-white p-3">
              <div className="grid gap-x-6 gap-y-1 sm:grid-cols-2">
                <p className="break-all">{s.site}: <span className="font-mono font-semibold">{r.slug}</span></p>
                <p className="break-all">{s.owner}: {owners.get(r.ownerId) ?? r.ownerId.slice(0, 8)}</p>
                <p className="text-ink-muted">{format(s.waiting, { date: dateFmt.format(r.createdAt) })}</p>
              </div>
              {r.sections.map((sec) => {
                const html = r.preview.sections.find((p) => p.id === sec.id)?.html ?? {};
                return (
                  <div key={sec.id} className="flex min-w-0 flex-col gap-3 rounded-lg bg-paper p-3">
                    <h3 className="font-semibold">{sec.name} <span className="font-mono text-xs text-ink-muted">({sec.id})</span></h3>
                    <div className="grid min-w-0 gap-3 md:grid-cols-2">
                      {(["en", "am"] as const).map((l) => (
                        <figure key={l} className="flex min-w-0 flex-col gap-1">
                          <figcaption className="text-xs font-semibold text-ink-muted">{l === "en" ? s.previewEn : s.previewAm}</figcaption>
                          {html[l] ? (
                            <iframe
                              sandbox=""
                              referrerPolicy="no-referrer"
                              title={format(s.previewTitle, { name: sec.name, lang: l === "en" ? s.previewEn : s.previewAm })}
                              srcDoc={previewDocument(html[l]!, r.preview.css, l)}
                              className="h-80 w-full rounded-lg border border-line bg-white"
                            />
                          ) : (
                            <p className="text-ink-muted">{s.noPreview}</p>
                          )}
                        </figure>
                      ))}
                    </div>
                    <details>
                      <summary className="flex min-h-11 pointer-fine:min-h-9 cursor-pointer items-center font-medium">{s.code}</summary>
                      <pre tabIndex={0} className="max-h-96 overflow-auto rounded-lg border border-line bg-white p-3 text-xs focus-visible:outline-2 focus-visible:outline-ink" dir="ltr"><code>{sec.code}</code></pre>
                    </details>
                    <details>
                      <summary className="flex min-h-11 pointer-fine:min-h-9 cursor-pointer items-center font-medium">{s.content}</summary>
                      <pre tabIndex={0} className="max-h-96 overflow-auto rounded-lg border border-line bg-white p-3 text-xs focus-visible:outline-2 focus-visible:outline-ink" dir="ltr"><code>{JSON.stringify({ content: sec.content, fallback: sec.fallback }, null, 2)}</code></pre>
                    </details>
                  </div>
                );
              })}
              <SpecialReviewForm t={t} id={r.id} lang={lang} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
