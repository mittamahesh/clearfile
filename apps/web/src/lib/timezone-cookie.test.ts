import { describe, expect, it } from "vitest";
import {
  parseTimezone,
  readCookie,
  syncTimezoneCookie,
  TIMEZONE_COOKIE,
  timezoneCookieText,
} from "./timezone-cookie";

describe("parseTimezone", () => {
  it("accepts a real IANA zone, plain or percent-encoded", () => {
    expect(parseTimezone("America/Chicago")).toBe("America/Chicago");
    expect(parseTimezone("Asia%2FKolkata")).toBe("Asia/Kolkata");
    expect(parseTimezone("  Europe/London ")).toBe("Europe/London");
  });

  it("treats missing, empty, unknown, oversized and broken values as no zone", () => {
    expect(parseTimezone(undefined)).toBeNull();
    expect(parseTimezone(null)).toBeNull();
    expect(parseTimezone("")).toBeNull();
    expect(parseTimezone("   ")).toBeNull();
    expect(parseTimezone("Mars/Olympus_Mons")).toBeNull();
    expect(parseTimezone("%E0%A4%A")).toBeNull();
    expect(parseTimezone(`America/${"x".repeat(80)}`)).toBeNull();
  });
});

describe("readCookie", () => {
  it("finds one cookie among several, and keeps an = inside the value", () => {
    expect(readCookie("a=1; clearfile-tz=Asia%2FTokyo; b=2", TIMEZONE_COOKIE)).toBe("Asia%2FTokyo");
    expect(readCookie("a=1; k=x=y", "k")).toBe("x=y");
    expect(readCookie("a=1", TIMEZONE_COOKIE)).toBeUndefined();
    expect(readCookie("", TIMEZONE_COOKIE)).toBeUndefined();
  });
});

describe("timezoneCookieText", () => {
  it("lasts a year, is Lax, and adds Secure only on https", () => {
    const text = timezoneCookieText("America/Chicago", false);
    expect(text).toBe("clearfile-tz=America%2FChicago; Path=/; Max-Age=31536000; SameSite=Lax");
    expect(text).not.toContain("HttpOnly");
    expect(timezoneCookieText("America/Chicago", true)).toMatch(/; Secure$/);
  });
});

describe("syncTimezoneCookie", () => {
  it("writes the cookie when it is missing", () => {
    const doc = { cookie: "" };
    expect(syncTimezoneCookie(doc, "Asia/Kolkata", false)).toBe(true);
    expect(doc.cookie).toContain("clearfile-tz=Asia%2FKolkata");
  });

  it("writes again when the zone changed, and leaves it alone when it did not", () => {
    const doc = { cookie: "clearfile-tz=America%2FChicago" };
    expect(syncTimezoneCookie(doc, "America/Chicago", false)).toBe(false);
    expect(doc.cookie).toBe("clearfile-tz=America%2FChicago");
    expect(syncTimezoneCookie(doc, "Europe/Paris", false)).toBe(true);
    expect(doc.cookie).toContain("Europe%2FParis");
  });

  it("replaces a bad cookie, and never writes a zone that is not real", () => {
    const bad = { cookie: "clearfile-tz=junk" };
    expect(syncTimezoneCookie(bad, "Europe/Paris", true)).toBe(true);
    const doc = { cookie: "" };
    expect(syncTimezoneCookie(doc, "Not/AZone", false)).toBe(false);
    expect(syncTimezoneCookie(doc, undefined, false)).toBe(false);
    expect(doc.cookie).toBe("");
  });
});
