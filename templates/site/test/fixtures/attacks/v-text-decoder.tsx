import { useState } from "react";
import { useSite } from "../custom-api";
import type { CustomProps, Text } from "../custom-api";
export default function X({ content }: CustomProps<{ t: Text }>) {
  const { text } = useSite();
  const w = new TextDecoder().decode(new Uint8Array([104, 105])); void w;
  return <p>{text(content.t)}</p>;
}
