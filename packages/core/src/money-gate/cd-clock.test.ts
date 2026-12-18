import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { checkCdClock, earliestConsummation } from "./cd-clock";
import { isHoliday } from "./scenario";

const none = () => false;

describe("earliestConsummation", () => {
  it("counts three business days after receipt, Saturdays included", () => {
    expect(earliestConsummation("2026-03-09", none)).toBe("2026-03-12"); // Mon -> Thu
    expect(earliestConsummation("2026-03-11", none)).toBe("2026-03-14"); // Wed -> Sat
  });

  it("skips Sundays", () => {
    expect(earliestConsummation("2026-03-13", none)).toBe("2026-03-17"); // Fri -> Tue
  });

  it("skips holidays", () => {
    expect(earliestConsummation("2026-07-01", isHoliday)).toBe("2026-07-06"); // Wed, Jul 3 off, Sun skipped
  });

  it("stops if the holiday rule never finds a business day", () => {
    expect(() => earliestConsummation("2026-03-09", () => true)).toThrow(RangeError);
  });

  it("property: never earlier than three days later, and never lands on a Sunday", () => {
    const day = fc
      .integer({ min: 0, max: 700 })
      .map((n) => new Date(Date.UTC(2026, 0, 1 + n)).toISOString().slice(0, 10));
    fc.assert(
      fc.property(day, (received) => {
        const earliest = earliestConsummation(received, none);
        const gap = (Date.parse(earliest) - Date.parse(received)) / 86_400_000;
        return gap >= 3 && gap <= 4 && new Date(`${earliest}T00:00:00Z`).getUTCDay() !== 0;
      }),
    );
  });
});

describe("cd-clock", () => {
  it("is held when either date is unknown", () => {
    expect(checkCdClock(null, "2026-03-16", none).status).toBe("held");
    expect(checkCdClock("2026-03-11", null, none).status).toBe("held");
  });

  it("fails dates that are not real", () => {
    expect(checkCdClock("2026-02-30", "2026-03-16", none).status).toBe("fail");
    expect(checkCdClock("2026-03-11", "soon", none).status).toBe("fail");
  });

  it("fails when closing is too soon, and names the earliest date", () => {
    const c = checkCdClock("2026-03-11", "2026-03-13", none);
    expect(c.status).toBe("fail");
    expect(c.detail).toContain("2026-03-14");
  });

  it("passes on the earliest date and after", () => {
    expect(checkCdClock("2026-03-11", "2026-03-14", none).status).toBe("pass");
    expect(checkCdClock("2026-03-11", "2026-03-20", none).status).toBe("pass");
  });

  it("fails, not throws, when the clock cannot be computed for a date", () => {
    const check = checkCdClock("2026-03-11", "2026-03-16", () => true);
    expect(check).toEqual({
      name: "cd-clock",
      status: "fail",
      detail: "The 3-day clock cannot be computed for these dates",
    });
    expect(checkCdClock("9999-12-31", "9999-12-31", none).status).toBe("fail");
  });

  it("fails closing before the CD was even received", () => {
    expect(checkCdClock("2026-03-11", "2026-03-01", none).status).toBe("fail");
  });
});
