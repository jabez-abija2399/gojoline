import { useSite, at } from "../custom-api";
import type { CustomProps, Text } from "../custom-api";
export default function S({ content }: CustomProps<{ t: Text }>) {
  const { text } = useSite();
  const rows = [17, 17, 31, 17, 17, 14, 4, 4, 4, 14];
  return (
    <div>
      <p>{text(content.t)}</p>
      <div className="grid grid-cols-5 gap-1 w-20">
        {Array.from({ length: 50 }, (_, i) => (
          <span key={i} className={((at(rows, Math.floor(i / 5)) ?? 0) & (16 >> (i % 5))) !== 0 ? "block h-4 bg-primary" : "block h-4"} />
        ))}
      </div>
    </div>
  );
}
