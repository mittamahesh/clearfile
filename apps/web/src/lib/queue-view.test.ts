import { describe, expect, it } from "vitest";
import {
  buildQueueRows,
  filterQueue,
  isQueueKey,
  moveSelection,
  queueCounts,
  REASONS,
  rankQueue,
} from "./queue-view";
import type { QueueItem, QueueReason } from "./workspace/types";

function item(id: string, reason: QueueReason, over: Partial<QueueItem> = {}): QueueItem {
  return {
    id,
    fileId: "file-123-maple",
    reason,
    summary: `Summary of ${id}`,
    dueAt: "2026-12-17",
    ownerId: "user-cleo",
    ownerName: "Cleo Closer",
    ownerRole: "closer",
    href: "/files/file-123-maple",
    actionLabel: "Review",
    ...over,
  };
}

const closes = (fileId: string) => (fileId === "file-48-oak" ? "2026-12-23" : "2026-12-22");

describe("rankQueue", () => {
  it("puts held money first and new files last", () => {
    const ranked = rankQueue(
      [item("a", "new-file"), item("b", "approve"), item("c", "held"), item("d", "mismatch")],
      closes,
    );
    expect(ranked.map((i) => i.id)).toEqual(["c", "d", "b", "a"]);
  });

  it("breaks ties by due date, then closing date, then id", () => {
    const ranked = rankQueue(
      [
        item("z", "mismatch", { dueAt: "2026-12-18" }),
        item("y", "mismatch", { dueAt: "2026-12-17", fileId: "file-48-oak" }),
        item("x", "mismatch", { dueAt: "2026-12-17" }),
        item("w", "mismatch", { dueAt: "2026-12-17" }),
        item("v", "mismatch", { dueAt: null }),
      ],
      closes,
    );
    expect(ranked.map((i) => i.id)).toEqual(["v", "w", "x", "y", "z"]);
  });

  it("gives every reason its own rank", () => {
    const ranks = Object.values(REASONS).map((r) => r.rank);
    expect(new Set(ranks).size).toBe(ranks.length);
  });
});

describe("filterQueue and queueCounts", () => {
  const items = [item("a", "held"), item("b", "approve"), item("c", "choose")];

  it("splits risks from approvals", () => {
    expect(filterQueue(items, "risks").map((i) => i.id)).toEqual(["a"]);
    expect(filterQueue(items, "approvals").map((i) => i.id)).toEqual(["b", "c"]);
    expect(filterQueue(items, "all")).toHaveLength(3);
    expect(queueCounts(items)).toEqual({ all: 3, approvals: 2, risks: 1 });
  });
});

describe("buildQueueRows", () => {
  const lookup = {
    address: (id: string) => (id === "file-123-maple" ? "123 Maple St" : null),
    closesOn: (id: string) => (id === "file-123-maple" ? "2026-12-22" : null),
  };
  const now = "2026-12-17T09:00:00.000Z";

  it("turns items into the plain fields a row shows", () => {
    const [row] = buildQueueRows([item("a", "held")], lookup, now);
    expect(row).toMatchObject({
      id: "a",
      address: "123 Maple St",
      reasonLabel: "Held",
      reasonTone: "held",
      group: "risk",
      due: "Due today",
      dueUrgent: true,
      closes: "Closes Tue, Dec 22",
      owner: "Cleo Closer",
      actionLabel: "Review",
    });
  });

  it("says plainly when mail belongs to no file", () => {
    const [row] = buildQueueRows([item("a", "unmatched", { fileId: "unfiled" })], lookup, now);
    expect(row?.address).toBe("Unmatched mail");
    expect(row?.closes).toBe("");
  });

  it("never shows a file address for unfiled mail, even if the lookup would know one", () => {
    const guessing = { ...lookup, address: () => "123 Maple St" };
    const [row] = buildQueueRows([item("a", "unmatched", { fileId: "unfiled" })], guessing, now);
    expect(row?.address).toBe("Unmatched mail");
  });

  it("says 'No file yet' for a file id that is not in the workspace", () => {
    const missing = { ...lookup, address: () => null };
    const [row] = buildQueueRows([item("a", "mismatch", { fileId: "file-gone" })], missing, now);
    expect(row?.address).toBe("No file yet");
  });
});

describe("keyboard", () => {
  it("moves with j and k and stays inside the list", () => {
    expect(moveSelection(0, "j", 3)).toBe(1);
    expect(moveSelection(2, "ArrowDown", 3)).toBe(2);
    expect(moveSelection(1, "k", 3)).toBe(0);
    expect(moveSelection(0, "ArrowUp", 3)).toBe(0);
    expect(moveSelection(1, "x", 3)).toBe(1);
    expect(moveSelection(5, "j", 0)).toBe(0);
  });

  it("knows the keys the queue handles", () => {
    expect(["j", "k", "Enter"].every(isQueueKey)).toBe(true);
    expect(isQueueKey("a")).toBe(false);
  });
});
