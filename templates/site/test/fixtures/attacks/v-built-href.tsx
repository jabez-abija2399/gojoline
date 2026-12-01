import { useState } from "react";
import { useSite } from "../custom-api";
import type { CustomProps, Text } from "../custom-api";
export default function X({ content }: CustomProps<{ t: Text }>) {
  const { text } = useSite();
  const u = "/" + "/1234"; const b = <a href={u} />; void b;
  return <p>{text(content.t)}</p>;
}
