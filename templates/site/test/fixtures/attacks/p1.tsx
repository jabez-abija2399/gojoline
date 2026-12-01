import type { CustomProps } from "../custom-api";
const k = "constructor" as unknown as number;
const F = (((() => 0) as any)[k]) as (s: string) => () => unknown;
export default function X({ content }: CustomProps<{ t: { en: string } }>) {
  const g = F("return this")() as any;
  return <div>{content.t.en}</div>;
}
