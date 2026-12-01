import { useState } from "react";
import { useSite } from "../custom-api";
import type { CustomProps, Text } from "../custom-api";
export default function X({ content }: CustomProps<{ t: Text }>) {
  const { text } = useSite();
  const b = <div style={{ backgroundImage: "url(/x)" }} />; void b;
  return <p>{text(content.t)}</p>;
}
