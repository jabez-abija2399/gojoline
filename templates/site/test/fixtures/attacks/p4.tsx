import type { CustomProps } from "../custom-api";
const k: number = JSON.parse('"constructor"');
export default function X({ content }: CustomProps<{ t: { en: string } }>) {
  const { view: w } = {} as any;
  const n = String.fromCharCode(119,105,110,100,111,119);
  return <div>{content.t.en}{"ABC"}</div>;
}
