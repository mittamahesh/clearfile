import { describe, expect, it } from "vitest";
import { activeNavId, MOBILE_NAV_IDS, NAV_ENTRIES } from "./navigation";

describe("activeNavId", () => {
  it("matches the home page only exactly", () => {
    expect(activeNavId("/")).toBe("today");
  });

  it("matches section paths and everything under them", () => {
    expect(activeNavId("/files")).toBe("files");
    expect(activeNavId("/files/new")).toBe("files");
    expect(activeNavId("/files/123-maple-st/settlement")).toBe("files");
    expect(activeNavId("/money")).toBe("money");
    expect(activeNavId("/settings")).toBe("settings");
  });

  it("does not match a path that only starts with the same letters", () => {
    expect(activeNavId("/filesystem")).toBeNull();
  });

  it("matches nothing for the client page", () => {
    expect(activeNavId("/status/maple-7kq2xv")).toBeNull();
  });
});

describe("navigation", () => {
  it("lists the six screens in the order the team uses them", () => {
    expect(NAV_ENTRIES.map((e) => e.id)).toEqual([
      "today",
      "files",
      "inbox",
      "money",
      "reports",
      "settings",
    ]);
  });

  it("shows how many need attention and how many are held", () => {
    expect(NAV_ENTRIES.find((e) => e.id === "today")?.badge).toMatchObject({
      count: 5,
      tone: "info",
    });
    expect(NAV_ENTRIES.find((e) => e.id === "money")?.badge).toMatchObject({
      count: 1,
      tone: "danger",
    });
  });

  it("keeps the phone tab bar to four tabs that exist", () => {
    expect(MOBILE_NAV_IDS).toHaveLength(4);
    for (const id of MOBILE_NAV_IDS) expect(NAV_ENTRIES.some((e) => e.id === id)).toBe(true);
  });
});
