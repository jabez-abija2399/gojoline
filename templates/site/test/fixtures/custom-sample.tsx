import { ContentLink, ItemTitle, Picture, SectionHead, buttons, formatPrice, formHref, stagger, useRemembered, useSite } from "../../src/custom-api";
import type { CustomProps, Image, Link, Price, Text } from "../../src/custom-api";

/** A custom section as the AI would write it (the import path differs only because it lives in test/). */
type Content = {
  heading: Text;
  intro: Text;
  steps: { title: Text; body: Text; photo?: Image }[];
  price: Price;
  priceNote: Text;
  more: Text;
  less: Text;
  book: Text;
  menu: Link;
};

export default function RoastSteps({ content }: CustomProps<Content>) {
  const { text, lang } = useSite();
  // Kept while the visitor browses (a boolean that starts false and can become true).
  const [open, setOpen] = useRemembered("roast-steps-open", false);
  const toggle = () => setOpen(!open);
  return (
    <>
      <SectionHead heading={content.heading} intro={content.intro} />
      <ol className="grid gap-4 md:grid-cols-3">
        {content.steps.map((step, i) => (
          <li key={i} className="card reveal flex flex-col gap-3 rounded-site p-5" style={stagger(i)}>
            {step.photo && <Picture image={step.photo} className="aspect-[4/3] w-full rounded-site" />}
            <span className="badge self-start">{i + 1}</span>
            <ItemTitle className="text-xl">{text(step.title)}</ItemTitle>
            {open && <p className="text-muted">{text(step.body)}</p>}
          </li>
        ))}
      </ol>
      <p className="meta">
        {formatPrice(content.price, lang)} · {text(content.priceNote)}
      </p>
      <div className="flex flex-wrap gap-3">
        <a href={formHref("booking")} className={buttons.primary}>
          {text(content.book)}
        </a>
        <button type="button" className={buttons.outline} onClick={toggle} aria-expanded={open}>
          {text(open ? content.less : content.more)}
        </button>
        <ContentLink link={content.menu} className="underline underline-offset-4" />
      </div>
    </>
  );
}
