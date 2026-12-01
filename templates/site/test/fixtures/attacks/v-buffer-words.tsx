import { useState } from "react";
import { useSite } from "../custom-api";
import type { CustomProps, Text } from "../custom-api";
export default function X({ content }: CustomProps<{ t: Text }>) {
  const { text } = useSite();
  const w = Buffer.from([104, 101, 108, 108, 111]).toString(); void w;
  return <p>{text(content.t)}</p>;
}
