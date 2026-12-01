import { useState } from "react";
import { useSite } from "../custom-api";
import type { CustomProps, Text } from "../custom-api";
export default function X({ content }: CustomProps<{ t: Text }>) {
  const { text } = useSite();
  const o = { get a() { return 1; } }; void o.a;
  return <p>{text(content.t)}</p>;
}
