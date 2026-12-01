import { useEffect, useState } from "react";
import type { CustomProps } from "../custom-api";
export default function Sec({ content }: CustomProps<{ n: number }>) {
  const [n, setN] = useState(0);
  useEffect(() => {
    setN(Array.from({ length: 1000 }, () => Array.from({ length: 1000 }, () => Array.from({ length: 1000 }, () => 1).length).length).length);
  }, []);
  return <p>{content.n + n}</p>;
}
