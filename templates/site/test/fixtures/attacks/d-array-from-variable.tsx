import { useEffect, useState } from "react";
import { ContentLink, useSite } from "../custom-api";
import type { CustomProps, Link, Text } from "../custom-api";
export default function X({ content }: CustomProps<{ t: Text; cta: Link }>) {
  const { text } = useSite();
  const n = 5000;
  const xs = Array.from({ length: n }, () => 0);
  return <p>{xs.length}</p>;
}
