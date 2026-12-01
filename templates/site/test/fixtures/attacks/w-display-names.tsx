import { useEffect, useState } from "react";
import { ContentLink, useSite } from "../custom-api";
import type { CustomProps, Link, Text } from "../custom-api";
export default function X({ content }: CustomProps<{ t: Text; cta: Link }>) {
  const { text } = useSite();
  const n = new Intl.DisplayNames(["en"], { type: "region" });
  return <p>{n.of("ET")}</p>;
}
