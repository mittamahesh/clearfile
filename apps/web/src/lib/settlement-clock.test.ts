import { UNKNOWN_CLOSING_DATE } from "@clearfile/core";
import { earliestClosingDate } from "@clearfile/rules";
import type { ClockView } from "@clearfile/workflows";
import { describe, expect, it } from "vitest";
import { buildClockModel, clockDays, roomLabel } from "./settlement-clock";

const view = (patch: Partial<ClockView>): ClockView => ({
  status: "ready",
  cdReceivedOn: "2026-12-16",
  earliestClosingDate: "2026-12-19",
  closingDate: "2026-12-23",
  restartedByCredit: false,
  reason: "ok",
  ...patch,
});

describe("clockDays", () => {
  it("counts three days, skips a Sunday, and ends on the rules package's earliest date", () => {
    const days = clockDays("2026-12-17", "2026-12-23");
    const counted = days.filter((d) => d.kind === "counted");
    expect(counted.map((d) => d.count)).toEqual([1, 2, 3]);
    expect(days.find((d) => d.isEarliest)?.iso).toBe("2026-12-21");
    expect(days.find((d) => d.kind === "skipped")).toMatchObject({
      iso: "2026-12-20",
      caption: "Sunday, not counted",
    });
    const earliest = earliestClosingDate("2026-12-17");
    expect(earliest.ok && earliest.value).toBe("2026-12-21");
  });

  it("skips a holiday and marks the planned closing day", () => {
    const days = clockDays("2026-12-23", "2026-12-30");
    expect(days.find((d) => d.iso === "2026-12-25")).toMatchObject({
      kind: "skipped",
      caption: "Holiday, not counted",
    });
    expect(days.find((d) => d.isClosing)?.iso).toBe("2026-12-30");
    const earliest = earliestClosingDate("2026-12-23");
    expect(days.find((d) => d.isEarliest)?.iso).toBe(earliest.ok ? earliest.value : "");
  });

  it("treats a year the holiday table does not cover as a holiday", () => {
    const days = clockDays("2101-03-01", "2101-03-08");
    expect(days.filter((d) => d.kind === "counted")).toHaveLength(0);
  });

  it("stops at the earliest date when the closing is too early", () => {
    const days = clockDays("2026-12-16", "2026-12-17");
    expect(days.at(-1)?.iso).toBe("2026-12-19");
    expect(days.find((d) => d.iso === "2026-12-17")?.isClosing).toBe(true);
  });
});

describe("buildClockModel with no closing date", () => {
  it("shows the clock as not started and the closing day as words", () => {
    const model = buildClockModel(
      view({
        status: "unknown",
        earliestClosingDate: null,
        closingDate: UNKNOWN_CLOSING_DATE,
        reason: "The closing date is not set yet, so the clock cannot be checked.",
      }),
    );
    expect(model).toMatchObject({ chip: "Not started", closing: "Not set yet", roomDays: null });
    expect(model.days).toEqual([]);
  });
});

describe("buildClockModel", () => {
  it("says on time, with the days of room", () => {
    const model = buildClockModel(view({}));
    expect(model).toMatchObject({
      tone: "clear",
      chip: "On time",
      received: "Wed, Dec 16",
      earliest: "Sat, Dec 19",
      closing: "Wed, Dec 23",
      roomDays: 4,
    });
    expect(model.days.length).toBeGreaterThan(4);
  });

  it("says too early when the closing is before the earliest date", () => {
    const model = buildClockModel(view({ status: "blocked", closingDate: "2026-12-18" }));
    expect(model).toMatchObject({ tone: "held", chip: "Too early", roomDays: -1 });
  });

  it("is not started, with no days drawn, when the disclosure has not been delivered", () => {
    const model = buildClockModel(
      view({ status: "unknown", cdReceivedOn: null, earliestClosingDate: null }),
    );
    expect(model).toMatchObject({ tone: "waiting", chip: "Not started", received: null, days: [] });
  });

  it("keeps the received date when the earliest date could not be worked out", () => {
    const model = buildClockModel(view({ status: "unknown", earliestClosingDate: null }));
    expect(model.received).toBe("Wed, Dec 16");
    expect(model.earliest).toBeNull();
  });
});

describe("roomLabel", () => {
  it("reads in plain words", () => {
    expect(roomLabel(null)).toBe("Clock has not started");
    expect(roomLabel(0)).toBe("Closes on the earliest day");
    expect(roomLabel(1)).toBe("1 day of room");
    expect(roomLabel(4)).toBe("4 days of room");
    expect(roomLabel(-1)).toBe("1 day too early");
    expect(roomLabel(-3)).toBe("3 days too early");
  });
});
