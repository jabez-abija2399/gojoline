import { useState } from "react";
import { useSite } from "../custom-api";
import type { CustomProps, Text } from "../custom-api";
export default function X({ content }: CustomProps<{ t: Text }>) {
  const { text } = useSite();
  const b = <a href="/x" target="_blank" />; void b;
  return <p>{text(content.t)}</p>;
}
