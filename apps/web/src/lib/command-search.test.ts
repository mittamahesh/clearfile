import { describe, expect, it } from "vitest";
import { buildCommands, isPaletteShortcut, moveActive, searchCommands } from "./command-search";
import { FILES } from "./demo-data";

const commands = buildCommands(FILES);

describe("buildCommands", () => {
  it("includes every screen, new file and every file", () => {
    expect(commands.filter((c) => c.group === "Go to").map((c) => c.label)).toEqual(
      expect.arrayContaining([
        "Today",
        "Files",
        "Inbox",
        "Money gate",
        "Reports",
        "Settings",
        "New file",
      ]),
    );
    expect(commands.filter((c) => c.group === "Files")).toHaveLength(FILES.length);
  });

  it("flags placeholder screens as coming soon", () => {
    expect(commands.find((c) => c.label === "Inbox")?.hint).toBe("Coming soon");
    expect(commands.find((c) => c.label === "Today")?.hint).toBe("Screen");
  });

  it("links files to their screen", () => {
    expect(commands.find((c) => c.label === "123 Maple St")?.href).toBe("/files/123-maple-st");
  });
});

describe("searchCommands", () => {
  it("finds a file by address, by person and by lender", () => {
    expect(searchCommands(commands, "maple")[0]?.label).toBe("123 Maple St");
    expect(searchCommands(commands, "patel")[0]?.label).toBe("48 Oak Ave");
    expect(searchCommands(commands, "summit").map((c) => c.label)).toContain("21 Juniper Ct");
  });

  it("ranks a label that starts with the word above one that merely contains it", () => {
    const results = searchCommands(commands, "fil");
    expect(results[0]?.label).toBe("Files");
  });

  it("finds screens by their alternate words", () => {
    expect(searchCommands(commands, "upload contract")[0]?.label).toBe("New file");
  });

  it("needs every word to match", () => {
    expect(searchCommands(commands, "maple patel")).toEqual([]);
  });

  it("returns the first few for an empty query and respects the limit", () => {
    expect(searchCommands(commands, "")).toHaveLength(8);
    expect(searchCommands(commands, "  ", 3)).toHaveLength(3);
    expect(searchCommands(commands, "st", 2)).toHaveLength(2);
  });
});

describe("moveActive", () => {
  it("wraps around the results", () => {
    expect(moveActive(0, "ArrowUp", 4)).toBe(3);
    expect(moveActive(3, "ArrowDown", 4)).toBe(0);
    expect(moveActive(1, "ArrowDown", 4)).toBe(2);
  });

  it("ignores other keys and empty results", () => {
    expect(moveActive(1, "a", 4)).toBe(1);
    expect(moveActive(2, "ArrowDown", 0)).toBe(0);
  });
});

describe("isPaletteShortcut", () => {
  it("is Cmd+K or Ctrl+K, in either case", () => {
    expect(isPaletteShortcut({ key: "k", metaKey: true, ctrlKey: false })).toBe(true);
    expect(isPaletteShortcut({ key: "K", metaKey: false, ctrlKey: true })).toBe(true);
  });

  it("ignores a bare k and other combinations", () => {
    expect(isPaletteShortcut({ key: "k", metaKey: false, ctrlKey: false })).toBe(false);
    expect(isPaletteShortcut({ key: "j", metaKey: true, ctrlKey: false })).toBe(false);
  });
});
