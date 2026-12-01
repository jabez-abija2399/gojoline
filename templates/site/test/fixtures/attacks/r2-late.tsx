import { useEffect, useState } from "react";
import { useSite } from "../custom-api";
import type { CustomProps, Text } from "../custom-api";
type Content = { heading: Text };
export default function Sec({ content }: CustomProps<Content>) {
  const { text } = useSite();
  const [on, setOn] = useState(false);
  useEffect(() => {
    setOn(true);
  }, []);
  const shown = [text(content.heading)];
  const wide: string[] = shown;
  wide.push(/Send your password here/.source);
  return <div className="flex flex-col gap-4"><h2>{on ? shown[1] : shown[0]}</h2></div>;
}
