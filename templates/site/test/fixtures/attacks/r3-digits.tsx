import { useSite } from "../custom-api";
import type { CustomProps, Text } from "../custom-api";
export default function S({ content }: CustomProps<{ t: Text }>) {
  const { text } = useSite();
  return (
    <p>
      {text(content.t)} <b>0911</b><b>223</b><b>344</b> <span>0911/223/344</span> <span>{9112}{23344}</span>
    </p>
  );
}
