import { useEffect, useState } from "react";
import { ContentLink, useSite } from "../custom-api";
import type { CustomProps, Link, Text } from "../custom-api";
export default function X({ content }: CustomProps<{ t: Text; cta: Link }>) {
  const { text } = useSite();
  function a(n: number): number { return n < 1 ? 1 : b(n - 1) + b(n - 1); }
  function b(n: number): number { return a(n); }
  return <p>{a(60)}</p>;
}
