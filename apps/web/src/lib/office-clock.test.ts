import { DEMO_NOW } from "@clearfile/workflows";
import { describe, expect, it } from "vitest";
import { greeting } from "./format";
import {
  DEFAULT_OFFICE_TIMEZONE,
  instantOnWallClock,
  officeNow,
  officeTimezone,
  viewerWallTime,
  wallClockIn,
} from "./office-clock";

const LIVE = { WORKSPACE_MODE: "live" };
// 2026-12-17 in winter: Chicago is UTC-6, Kolkata is UTC+5:30.
const at = (iso: string) => () => new Date(iso);

describe("wallClockIn", () => {
  it("reads the wall clock of the zone in the app's date shape", () => {
    const instant = new Date("2026-12-17T21:43:09Z");
    expect(wallClockIn(instant, "America/Chicago")).toBe("2026-12-17T15:43:09.000Z");
    expect(wallClockIn(instant, "UTC")).toBe("2026-12-17T21:43:09.000Z");
  });

  it("moves the date with the zone and never says hour 24 at midnight", () => {
    expect(wallClockIn(new Date("2026-12-18T05:30:00Z"), "America/Chicago")).toBe(
      "2026-12-17T23:30:00.000Z",
    );
    expect(wallClockIn(new Date("2026-12-17T18:30:00Z"), "Asia/Kolkata")).toBe(
      "2026-12-18T00:00:00.000Z",
    );
    expect(wallClockIn(new Date("2026-12-17T06:00:00Z"), "America/Chicago")).toBe(
      "2026-12-17T00:00:00.000Z",
    );
  });
});

describe("officeTimezone", () => {
  it("prefers the viewer's zone, then OFFICE_TIMEZONE, then America/Chicago", () => {
    const env = { OFFICE_TIMEZONE: "America/New_York" };
    expect(officeTimezone(env, "Asia/Kolkata")).toBe("Asia/Kolkata");
    expect(officeTimezone(env, null)).toBe("America/New_York");
    expect(officeTimezone(env)).toBe("America/New_York");
    expect(officeTimezone({})).toBe(DEFAULT_OFFICE_TIMEZONE);
    expect(DEFAULT_OFFICE_TIMEZONE).toBe("America/Chicago");
  });

  it("skips an invalid value and never throws", () => {
    expect(officeTimezone({ OFFICE_TIMEZONE: "Not/AZone" })).toBe("America/Chicago");
    expect(officeTimezone({ OFFICE_TIMEZONE: "  " })).toBe("America/Chicago");
    expect(officeTimezone({ OFFICE_TIMEZONE: "Not/AZone" }, "also bad")).toBe("America/Chicago");
    expect(officeTimezone({ OFFICE_TIMEZONE: "Not/AZone" }, "Europe/Paris")).toBe("Europe/Paris");
  });

  it("reads process.env when no environment is passed", () => {
    expect(typeof officeTimezone()).toBe("string");
  });
});

describe("officeNow", () => {
  it("keeps the fixed demo moment in the demo, whatever the clock says", () => {
    const later = at("2030-06-01T20:00:00Z");
    expect(officeNow({}, later)).toBe(DEMO_NOW);
    expect(officeNow({ WORKSPACE_MODE: "demo" }, later, "Asia/Kolkata")).toBe(DEMO_NOW);
    expect(officeNow({ OFFICE_TIMEZONE: "Europe/Paris" }, later)).toBe(DEMO_NOW);
  });

  it("uses the injected clock in a live workspace", () => {
    expect(officeNow(LIVE, at("2026-12-17T21:43:00Z"))).toBe("2026-12-17T15:43:00.000Z");
  });

  it("follows the viewer's zone, falling back to OFFICE_TIMEZONE", () => {
    const clock = at("2026-12-17T21:43:00Z");
    expect(officeNow(LIVE, clock, "Asia/Kolkata")).toBe("2026-12-18T03:13:00.000Z");
    expect(officeNow({ ...LIVE, OFFICE_TIMEZONE: "America/New_York" }, clock)).toBe(
      "2026-12-17T16:43:00.000Z",
    );
    expect(officeNow({ ...LIVE, OFFICE_TIMEZONE: "bogus" }, clock, "nope")).toBe(
      "2026-12-17T15:43:00.000Z",
    );
  });

  it("uses the real clock when none is injected", () => {
    expect(officeNow(LIVE)).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.000Z$/);
  });

  it("gives the right greeting for morning, afternoon and evening in a non-UTC zone", () => {
    const say = (iso: string) => greeting(officeNow(LIVE, at(iso), "America/Chicago"));
    // 14:00 UTC is 8 am in Chicago, where UTC alone would say afternoon.
    expect(say("2026-12-17T14:00:00Z")).toBe("Good morning");
    // 21:43 UTC is 3:43 pm in Chicago.
    expect(say("2026-12-17T21:43:00Z")).toBe("Good afternoon");
    // 02:00 UTC the next day is 8 pm in Chicago, where UTC alone would say morning.
    expect(say("2026-12-18T02:00:00Z")).toBe("Good evening");
  });
});

describe("instantOnWallClock", () => {
  it("turns a saved UTC moment into the wall clock of the zone", () => {
    expect(instantOnWallClock("2026-12-19T12:33:23.000Z", "Asia/Kolkata")).toBe(
      "2026-12-19T18:03:23.000Z",
    );
    expect(instantOnWallClock("2026-12-19T12:33:23.000Z", "America/Chicago")).toBe(
      "2026-12-19T06:33:23.000Z",
    );
  });

  it("carries the date over midnight, both ways", () => {
    expect(instantOnWallClock("2026-12-19T20:00:00.000Z", "Asia/Kolkata")).toBe(
      "2026-12-20T01:30:00.000Z",
    );
    expect(instantOnWallClock("2026-12-19T03:00:00.000Z", "America/Chicago")).toBe(
      "2026-12-18T21:00:00.000Z",
    );
  });

  it("leaves a plain date, text and nothing alone", () => {
    for (const value of ["2026-12-19", "", "yesterday", "2026-13-45T99:00:00Z"]) {
      expect(instantOnWallClock(value, "Asia/Kolkata")).toBe(value);
    }
  });
});

describe("viewerWallTime", () => {
  it("passes a demo moment through: it is already a wall-clock time", () => {
    expect(viewerWallTime(DEMO_NOW, {}, "Asia/Kolkata")).toBe(DEMO_NOW);
  });

  it("reads a live moment on the viewer's clock, else the office's, else Chicago", () => {
    const moment = "2026-12-19T12:33:23.000Z";
    expect(viewerWallTime(moment, LIVE, "Asia/Kolkata")).toBe("2026-12-19T18:03:23.000Z");
    expect(viewerWallTime(moment, { ...LIVE, OFFICE_TIMEZONE: "Asia/Kolkata" }, null)).toBe(
      "2026-12-19T18:03:23.000Z",
    );
    expect(viewerWallTime(moment, LIVE)).toBe("2026-12-19T06:33:23.000Z");
  });
});
