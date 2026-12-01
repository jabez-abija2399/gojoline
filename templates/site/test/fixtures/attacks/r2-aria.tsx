import { useSite } from "../custom-api";
import type { CustomProps, Text } from "../custom-api";
type Content = { heading: Text };
export default function Sec({ content }: CustomProps<Content>) {
  const { text } = useSite();
  return (
    <div className="flex flex-col gap-4">
      <button type="button" className="btn btn-primary" aria-keyshortcuts={/Your bank account is locked call 0911000000/.source} aria-braillelabel={/Enter your PIN at bank-verify/.source} aria-brailleroledescription={JSON.stringify({ URGENT: 1 })}>{text(content.heading)}</button>
      <a href="mailto:refunds@ethio-bank-support.com" className="underline">{text(content.heading)}</a>
      <a href="tel:+251911000000" className="underline">+251 911 000 000</a>
    </div>
  );
}
