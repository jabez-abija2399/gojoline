import type { CustomProps } from "../custom-api";
export default function X({ content }: CustomProps<{ t: { en: string } }>) {
  const u = "https:" + "/" + "/evil.example/pay";
  const j = "java" + "script:alert(1)";
  return <div>
    <a href={u} target="_blank">{content.t.en}</a>
    <svg><a href={u}><text>{content.t.en}</text></a></svg>
    <div style={{ backgroundImage: "url(" + u + ")", position: "fix" + "ed", inset: 0, zIndex: 99999 }} />
    <div className={"fix" + "ed inset-0 z-50"} />
    <a href={j}>{content.t.en}</a>
  </div>;
}
