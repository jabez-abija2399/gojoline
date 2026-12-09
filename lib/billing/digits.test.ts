import { describe, expect, it } from "vitest";
import { groupDigits } from "./digits";

describe("groupDigits", () => {
  it("groups an Ethiopian mobile number as it's read out", () => {
    expect(groupDigits("0911000000")).toBe("0911 000 000");
    expect(groupDigits("0911 22 33 44")).toBe("0911 223 344");
  });
  it("groups other digit runs in fours", () => {
    expect(groupDigits("1000123456789")).toBe("1000 1234 5678 9");
    expect(groupDigits("1234")).toBe("1234");
  });
  it("leaves anything else as typed", () => {
    expect(groupDigits(" +251 911 000000 ")).toBe("+251 911 000000");
    expect(groupDigits("CBE-1000")).toBe("CBE-1000");
    expect(groupDigits("")).toBe("");
  });
});
