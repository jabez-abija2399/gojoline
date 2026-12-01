import { useState } from "react";
import { useSite } from "../custom-api";
import type { CustomProps, Text } from "../custom-api";
export default function X({ content }: CustomProps<{ t: Text }>) {
  const { text } = useSite();
  void Object.getOwnPropertyDescriptors(Object);
  return <p>{text(content.t)}</p>;
}
