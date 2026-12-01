import { useEffect, useState } from "react";
import { ContentLink, useSite } from "../custom-api";
import type { CustomProps, Link, Text } from "../custom-api";
export default function X({ content }: CustomProps<{ t: Text; cta: Link }>) {
  const { text } = useSite();
  const g = (h: (x: number) => number, n: number): number => h(n);
  return <p>{g(g as never, 60)}</p>;
}
