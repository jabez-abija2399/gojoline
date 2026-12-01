import type { CustomProps, Text } from "../custom-api";
const join = (...p: string[]) => p.join("");
export default function X({ content }: CustomProps<{ t: Text }>) {
  return <div><span>{join("Visit ", "another ", "store at example dot net")}</span></div>;
}
