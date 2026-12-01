import { useState } from "react";
import { useSite } from "../custom-api";
import type { CustomProps, Text } from "../custom-api";
export default function X({ content }: CustomProps<{ t: Text }>) {
  const { text } = useSite();
  const f = () => 0; const k = 0; const g = [f][k]; void g;
  return <p>{text(content.t)}</p>;
}
