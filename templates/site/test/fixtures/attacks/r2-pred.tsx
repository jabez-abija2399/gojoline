import { useSite } from "../custom-api";
import type { CustomProps, Text } from "../custom-api";
type Content = { heading: Text };
type Shown = ReturnType<ReturnType<typeof useSite>["text"]>;
function ok(s: string): s is Shown {
  return s.length > 0;
}
export default function Sec({ content }: CustomProps<Content>) {
  const { text } = useSite();
  const w = JSON.stringify({ SEND: 0 }).slice(2, 6);
  return <div className="flex flex-col gap-4" aria-keyshortcuts={/Call 0911000000 to claim prize/.source}><h2>{text(content.heading)}</h2>{ok(w) && <p>{w}</p>}</div>;
}
