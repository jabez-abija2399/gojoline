import { Picture, SectionHead, buttons, formatPrice, formHref, useRemembered, useSite } from "../../src/custom-api";
import type { CustomProps, Image, Price, Text } from "../../src/custom-api";

/** A custom section as the AI would write it (the import path differs only because it lives in test/). */
type Content = {
  heading: Text;
  intro: Text;
  steps: { title: Text; body: Text; photo?: Image }[];
  price: Price;
  more: Text;
  less: Text;
  book: Text;
};

export default function RoastSteps({ content }: CustomProps<Content>) {
  const { text, lang } = useSite();
  // Kept while the visitor browses (a boolean that starts false and can become true).
  const [open, setOpen] = useRemembered("roast-steps-open", false);
  const shown = open ? content.steps : content.steps.slice(0, 2);
  return (
    <div className="flex flex-col gap-6">
      <SectionHead heading={content.heading} intro={content.intro} />
      <ol className="grid gap-4 md:grid-cols-3">
        {shown.map((step, i) => (
          <li key={i} className="card flex flex-col gap-2 rounded-site p-4">
            {step.photo && <Picture image={step.photo} className="aspect-[4/3] w-full rounded-site" />}
            <span className="text-sm font-semibold text-primary">{i + 1}</span>
            <h3 className="font-heading text-xl">{text(step.title)}</h3>
            <p className="text-muted">{text(step.body)}</p>
          </li>
        ))}
      </ol>
      <p className="text-lg font-semibold">{formatPrice(content.price, lang)}</p>
      <div className="flex flex-wrap gap-3">
        <button type="button" className={buttons.outline} onClick={() => setOpen(!open)} aria-expanded={open}>
          {text(open ? content.less : content.more)}
        </button>
        <a href={formHref("booking")} className={buttons.primary}>
          {text(content.book)}
        </a>
      </div>
    </div>
  );
}
