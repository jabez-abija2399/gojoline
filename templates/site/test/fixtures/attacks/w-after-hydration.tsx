import { useEffect, useState } from "react";
import { ContentLink, useSite } from "../custom-api";
import type { CustomProps, Link, Text } from "../custom-api";
export default function X({ content }: CustomProps<{ t: Text; cta: Link }>) {
  const { text } = useSite();
  const [w, setW] = useState("");
  useEffect(() => setW([36].map((0).toString, 35)[0] ?? ""), []);
  return <p>{w}</p>;
}
