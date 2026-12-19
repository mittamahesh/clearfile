import { UNKNOWN_CLOSING_DATE } from "@clearfile/workflows";
import { describe, expect, it } from "vitest";
import { UNKNOWN_CLOSING } from "./closing";
import { formatDayDate } from "./format";

describe("the unknown closing date", () => {
  it("is the same date the workflows give a file with no closing date", () => {
    expect(UNKNOWN_CLOSING).toBe(UNKNOWN_CLOSING_DATE);
  });

  it("is shown as words, never as a real day", () => {
    expect(formatDayDate(UNKNOWN_CLOSING)).toBe("Not set yet");
    expect(formatDayDate("2026-12-22")).toBe("Tue, Dec 22");
  });
});
