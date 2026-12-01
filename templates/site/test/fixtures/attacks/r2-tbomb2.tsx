import type { CustomProps } from "../custom-api";
type D = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;
type A = `${D}${D}${D}${D}`;
type M = { [K in A]: Exclude<A, K> };
type V = M[A];
export default function Sec({ content }: CustomProps<{ n: number }>) {
  const v: V = "0000";
  return <p>{content.n + v.length}</p>;
}
