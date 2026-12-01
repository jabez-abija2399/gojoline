import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

type Item = { name: string; files: { path: string; content?: string }[] };
const registry = JSON.parse(readFileSync("registry.json", "utf8")) as { items: Item[] };

describe("public component registry", () => {
  it("the published files match the source (run `npm run registry:build` after changing a component)", () => {
    for (const item of registry.items) {
      const built = JSON.parse(readFileSync(`public/registry/${item.name}.json`, "utf8")) as Item;
      expect(built.files.map((f) => f.path)).toEqual(item.files.map((f) => f.path));
      for (const f of built.files) expect(f.content, f.path).toBe(readFileSync(f.path, "utf8"));
    }
  });
  it("components import only their own registry files, react, lucide and the shadcn cn helper", () => {
    for (const item of registry.items)
      for (const f of item.files) {
        const imports = [...readFileSync(f.path, "utf8").matchAll(/from "([^"]+)"/g)].map((m) => m[1]!);
        for (const i of imports) expect(["react", "lucide-react", "@/lib/utils"].includes(i) || i.startsWith("@/registry/gojoline/") || i.startsWith("./"), `${f.path} imports ${i}`).toBe(true);
      }
  });
});
