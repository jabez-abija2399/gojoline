import { useState } from "react";
import { useSite } from "../custom-api";
import type { CustomProps, Text } from "../custom-api";
export default function X({ content }: CustomProps<{ t: Text }>) {
  const { text } = useSite();
  const [v, setV] = useState<object>({}); void Object.values(v); const b = <button type="button" onClick={setV} />; void b;
  return <p>{text(content.t)}</p>;
}
