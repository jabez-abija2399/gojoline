import type { CustomProps } from "../custom-api";
type D = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;
type A = `${D}${D}${D}${D}`;
type B = `${D}${D}${D}${D}_`;
type X = { [K in A]: K };
type Y = { [K in B]: K };
type C = X extends Y ? 1 : 0;
type E = Exclude<A, `${D}${D}${D}1`> extends Exclude<A, `${D}${D}${D}2`> ? 1 : 0;
type F = A extends infer Q ? (Q extends `${infer P}${D}` ? `${P}${D}${D}` : 0) : 0;
export default function Sec({ content }: CustomProps<{ n: number }>) {
  const c: C | E | F | 0 = 0;
  return <p>{content.n + c}</p>;
}
