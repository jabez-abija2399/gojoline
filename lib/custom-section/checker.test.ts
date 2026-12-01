import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { checkCustomSource } from "@/templates/site/scripts/custom-check";
import { anchorsIn, checkCode, stringsIn } from "./checker";
import { goodCode } from "./testing";

const attack = readFileSync("templates/site/test/fixtures/attacks/p1.tsx", "utf8");

describe("the checker's worker thread", () => {
  it("answers exactly what the template build's checker answers", async () => {
    expect(await checkCode(goodCode)).toEqual([]);
    expect(await checkCode(attack)).toEqual(checkCustomSource(attack));
    expect(await stringsIn('const a = "x";')).toEqual(["x"]);
    expect(await anchorsIn('export default function S() { return <a href="#menu" />; }')).toEqual(["menu"]);
  });

  it("answers several calls at once, each with its own result", async () => {
    const [a, b] = await Promise.all([checkCode(goodCode), checkCode(attack)]);
    expect(a).toEqual([]);
    expect(b.length).toBeGreaterThan(0);
  });
});
