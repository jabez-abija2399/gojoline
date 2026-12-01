import { useState } from "react";
import { useSite } from "../custom-api";
import type { CustomProps, Text } from "../custom-api";
export default function X({ content }: CustomProps<{ t: Text }>) {
  const { text } = useSite();
  const o = { a: 1 }; const { view } = o; void view;
  return <p>{text(content.t)}</p>;
}
