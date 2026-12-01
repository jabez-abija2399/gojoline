import { useState } from "react";
import { useSite } from "../custom-api";
import type { CustomProps, Text } from "../custom-api";
export default function X({ content }: CustomProps<{ t: Text }>) {
  const { text } = useSite();
  const xs = [1]; const i = 0; void xs?.[i];
  return <p>{text(content.t)}</p>;
}
