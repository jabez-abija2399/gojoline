import { describe, expect, it } from "vitest";
import { dateProblem, isRealDate, todayIso, wantsFutureDate } from "@/templates/site/src/lib/form-range";

const today = "2026-12-08";

describe("booking dates", () => {
  it("checks only date fields that clearly book something ahead", () => {
    for (const name of ["date", "pickup_date", "delivery_date", "booking_date", "appointment", "check_in", "event_date", "visit_date"]) {
      expect(wantsFutureDate({ type: "date", name })).toBe(true);
    }
    for (const name of ["date_of_birth", "dob", "last_visit", "purchase_date", "incident_date", "graduation_date"]) {
      expect(wantsFutureDate({ type: "date", name })).toBe(false);
    }
    expect(wantsFutureDate({ type: "text", name: "date" })).toBe(false);
  });
  it("gives today in local time", () => {
    expect(todayIso(new Date(2026, 11, 8, 10, 0))).toBe(today);
  });
  it("rejects a day already gone and accepts today or later", () => {
    const f = { type: "date" as const, name: "date" };
    expect(dateProblem(f, "2020-01-01", today)).toBe("fieldDatePast");
    expect(dateProblem(f, "2026-12-07", today)).toBe("fieldDatePast");
    expect(dateProblem(f, "2026-12-08", today)).toBeNull();
    expect(dateProblem(f, "2027-01-01", today)).toBeNull();
  });
  it("leaves other date fields and unreadable values alone", () => {
    expect(dateProblem({ type: "date", name: "last_visit" }, "2020-01-01", today)).toBeNull();
    expect(dateProblem({ type: "date", name: "date" }, "soon", today)).toBeNull();
  });
  it("knows a real calendar day", () => {
    expect(isRealDate("2026-12-08")).toBe(true);
    expect(isRealDate("2028-02-29")).toBe(true);
    expect(isRealDate("2026-02-29")).toBe(false);
    expect(isRealDate("2026-13-45")).toBe(false);
    expect(isRealDate("9999-99-99")).toBe(false);
  });
});
