import { useEffect, useState } from "react";
import { ContentLink, useSite } from "../custom-api";
import type { CustomProps, Link, Text } from "../custom-api";
export default function X({ content }: CustomProps<{ t: Text; cta: Link }>) {
  const { text } = useSite();
  const o = { en: (content.t.en ?? "").slice(0, 3) };
  return <p>{text(o)}</p>;
}
