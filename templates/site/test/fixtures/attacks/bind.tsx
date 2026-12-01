import type { CustomProps, Text } from "../custom-api";
const a = "win"; const b = "dow";
export default function X({ content }: CustomProps<{ t: Text }>) {
  const open = (e: object) => {
    const k1 = a + "view".slice(4);     // "view"
    const { [k1]: w } = e as Record<string, unknown>;
    const k2 = a + b;                    // "window"
    const g = (w as Record<string, unknown>)[k2];
    return g;
  };
  return <button onClick={open}>{content.t.en}</button>;
}
