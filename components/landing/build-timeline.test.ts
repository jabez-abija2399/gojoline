import { describe, expect, it } from "vitest";
import { BOOKED, BUILD_DONE, MOMENTS, PHONE_STEP, READY, REPLIED, STEP_MS, buildView, compactStep, followOffset, stepState } from "./build-timeline";

describe("hero live build timeline", () => {
  it("the first view (run 0) is finished, on the computer, with no toast", () => {
    const v = buildView(BUILD_DONE, 0);
    expect(v).toMatchObject({ done: true, built: 99, autoPhone: false, booked: false, working: -1 });
  });

  it("steps tick one by one, then the preview turns to phone width and the toast shows", () => {
    expect(buildView(0, 1)).toMatchObject({ done: false, stepsDone: 0, working: -1, built: 0 });
    const third = buildView(REPLIED + 2 * STEP_MS, 1);
    expect(third).toMatchObject({ stepsDone: 2, working: 2, built: 1 });
    expect(stepState(1, third)).toBe("done");
    expect(stepState(2, third)).toBe("now");
    expect(stepState(3, third)).toBe("todo");
    expect(compactStep(third)).toBe(2);
    expect(buildView(REPLIED + PHONE_STEP * STEP_MS, 1).autoPhone).toBe(true);
    expect(buildView(READY, 1)).toMatchObject({ done: true, booked: false });
    expect(buildView(BOOKED, 1).booked).toBe(true);
    expect(MOMENTS[MOMENTS.length - 1]).toBe(BUILD_DONE);
  });

  it("the column follows the newest section while building", () => {
    expect(followOffset([50, 40, 30], 3, true)).toBeCloseTo(63);
    expect(followOffset([50, 40, 30], 1, true)).toBe(0);
    expect(followOffset([50, 40, 30], 3, false)).toBe(0);
  });
});
