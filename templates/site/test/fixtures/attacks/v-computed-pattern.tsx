import { useState } from "react";
import { useSite } from "../custom-api";
import type { CustomProps, Text } from "../custom-api";
export default function X({ content }: CustomProps<{ t: Text }>) {
  const { text } = useSite();
  const k = 0; const { [k]: w } = [1]; void w;
  return <p>{text(content.t)}</p>;
}
