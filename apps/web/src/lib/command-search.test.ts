import { describe, expect, it } from "vitest";
import {
  buildCommands,
  type Command,
  isPaletteShortcut,
  moveActive,
  searchCommands,
} from "./command-search";

const fileCommands: Command[] = [
  {
    id: "file-file-123-maple",
    group: "Files",
    label: "123 Maple St",
    hint: "J. Rivera · Needs review",
    href: "/files/file-123-maple",
    keywords: "J. Rivera P. Okafor Harbor Mortgage",
  },
  {
    id: "file-file-48-oak",
    group: "Files",
    label: "48 Oak Ave",
    hint: "M. Patel · Waiting on others",
    href: "/files/file-48-oak",
    keywords: "M. Patel Willa Fenwick Summit Bank",
  },
];
const commands = buildCommands(fileCommands);

describe("buildCommands", () => {
  it("puts every screen and New file before the files it is given", () => {
    expect(commands.filter((c) => c.group === "Go to").map((c) => c.label)).toEqual([
      "Today",
      "Files",
      "Inbox",
      "Money gate",
      "Reports",
      "Settings",
      "New file",
    ]);
    expect(commands.filter((c) => c.group === "Files")).toEqual(fileCommands);
  });

  it("labels every screen as a screen, none as coming soon", () => {
    expect(commands.find((c) => c.label === "Inbox")?.hint).toBe("Screen");
  });
});

describe("searchCommands", () => {
  it("finds a file by address, by person and by lender", () => {
    expect(searchCommands(commands, "maple")[0]?.label).toBe("123 Maple St");
    expect(searchCommands(commands, "patel")[0]?.label).toBe("48 Oak Ave");
    expect(searchCommands(commands, "summit")[0]?.label).toBe("48 Oak Ave");
  });

  it("ranks a label that starts with the word above one that merely contains it", () => {
    expect(searchCommands(commands, "fil")[0]?.label).toBe("Files");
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
    expect(searchCommands(commands, "e", 2)).toHaveLength(2);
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
