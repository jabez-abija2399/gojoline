import { useState } from "react";
import { useSite } from "../custom-api";
import type { CustomProps, Text } from "../custom-api";
export default function X({ content }: CustomProps<{ t: Text }>) {
  const { text } = useSite();
  const go = (e: object) => Object.values(e); void go; const b = <button type="button" onClick={go} />; void b;
  return <p>{text(content.t)}</p>;
}
