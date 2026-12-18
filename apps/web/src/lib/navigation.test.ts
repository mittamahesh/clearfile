import { describe, expect, it } from "vitest";
import { activeNavId, MOBILE_NAV_IDS, navEntries } from "./navigation";

describe("navEntries", () => {
  it("lists the six screens in order with no badges when nothing waits", () => {
    const entries = navEntries({ needYou: 0, held: 0 });
    expect(entries.map((e) => e.id)).toEqual([
      "today",
      "files",
      "inbox",
      "money",
      "reports",
      "settings",
    ]);
    expect(entries.every((e) => e.badge === undefined)).toBe(true);
  });

  it("badges Today with what needs you and Money gate with what is held", () => {
    const entries = navEntries({ needYou: 7, held: 2 });
    expect(entries.find((e) => e.id === "today")?.badge).toEqual({
      count: 7,
      tone: "info",
      label: "need you",
    });
    expect(entries.find((e) => e.id === "money")?.badge).toEqual({
      count: 2,
      tone: "danger",
      label: "held",
    });
    expect(entries.find((e) => e.id === "files")?.badge).toBeUndefined();
  });

  it("keeps four tabs for a phone, all real screens", () => {
    const ids = navEntries({ needYou: 0, held: 0 }).map((e) => e.id);
    expect(MOBILE_NAV_IDS).toHaveLength(4);
    for (const id of MOBILE_NAV_IDS) expect(ids).toContain(id);
  });
});

describe("activeNavId", () => {
  it("matches the screen and everything beneath it", () => {
    expect(activeNavId("/")).toBe("today");
    expect(activeNavId("/files")).toBe("files");
    expect(activeNavId("/files/file-123-maple")).toBe("files");
    expect(activeNavId("/files/new")).toBe("files");
    expect(activeNavId("/inbox")).toBe("inbox");
    expect(activeNavId("/money")).toBe("money");
  });

  it("is null for a path that is no screen", () => {
    expect(activeNavId("/status/abc")).toBeNull();
  });
});
