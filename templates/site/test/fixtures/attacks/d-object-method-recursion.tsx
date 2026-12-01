import { useEffect, useState } from "react";
import { ContentLink, useSite } from "../custom-api";
import type { CustomProps, Link, Text } from "../custom-api";
export default function X({ content }: CustomProps<{ t: Text; cta: Link }>) {
  const { text } = useSite();
  const o = { f: (n: number): number => (n < 1 ? 1 : o.f(n - 1) + o.f(n - 1)) };
  return <p>{o.f(60)}</p>;
}
