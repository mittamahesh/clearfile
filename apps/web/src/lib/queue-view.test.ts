import { describe, expect, it } from "vitest";
import { FILES, QUEUE_ITEMS } from "./demo-data";
import {
  buildQueueRows,
  filterQueue,
  isQueueKey,
  moveSelection,
  queueCounts,
  REASONS,
  rankQueue,
} from "./queue-view";

const closesOn = (id: string) => FILES.find((f) => f.id === id)?.closesOn ?? "9999-12-31";

describe("rankQueue", () => {
  const ranked = rankQueue(QUEUE_ITEMS, closesOn);

  it("puts held money first, then mismatches, then over-limit, then approvals", () => {
    expect(ranked.map((item) => item.reason)).toEqual([
      "held",
      "mismatch",
      "over-limit",
      "approve",
      "new-file",
    ]);
  });

  it("does not change the list it is given", () => {
    const before = QUEUE_ITEMS.map((i) => i.id);
    rankQueue(QUEUE_ITEMS, closesOn);
    expect(QUEUE_ITEMS.map((i) => i.id)).toEqual(before);
  });

  it("breaks ties by due time, then closing date, then id", () => {
    const base = {
      fileId: "a",
      reason: "approve" as const,
      summary: "",
      ownerId: "dana",
      href: "/",
      actionLabel: "Go",
    };
    const items = [
      { ...base, id: "z", dueAt: "2026-12-17T15:00" },
      { ...base, id: "y", dueAt: "2026-12-17T09:00" },
      { ...base, id: "b", fileId: "late", dueAt: "2026-12-17T15:00" },
      { ...base, id: "a", dueAt: "2026-12-17T15:00" },
    ];
    const order = rankQueue(items, (id) => (id === "late" ? "2027-02-01" : "2026-12-20")).map(
      (i) => i.id,
    );
    expect(order).toEqual(["y", "a", "z", "b"]);
  });
});

describe("filterQueue and queueCounts", () => {
  it("splits risks from approvals", () => {
    expect(filterQueue(QUEUE_ITEMS, "risks")).toHaveLength(3);
    expect(filterQueue(QUEUE_ITEMS, "approvals")).toHaveLength(2);
    expect(filterQueue(QUEUE_ITEMS, "all")).toHaveLength(5);
  });

  it("counts every group", () => {
    expect(queueCounts(QUEUE_ITEMS)).toEqual({ all: 5, approvals: 2, risks: 3 });
    expect(queueCounts([])).toEqual({ all: 0, approvals: 0, risks: 0 });
  });
});

describe("buildQueueRows", () => {
  const rows = buildQueueRows(
    rankQueue(QUEUE_ITEMS, closesOn),
    {
      address: (id) => FILES.find((f) => f.id === id)?.address ?? "?",
      closesOn,
      owner: (id) => (id === "dana" ? "Dana Kim" : "Other"),
    },
    "2026-12-17T08:30",
  );

  it("turns the top item into plain fields", () => {
    expect(rows[0]).toMatchObject({
      address: "123 Maple St",
      reasonLabel: "Held",
      reasonTone: "held",
      group: "risk",
      due: "Due by noon",
      dueUrgent: true,
      closes: "Closes Tue, Dec 22",
      owner: "Dana Kim",
      actionLabel: "Review",
    });
  });

  it("gives every reason a label with a status tone", () => {
    for (const reason of Object.values(REASONS)) {
      expect(reason.label.length).toBeGreaterThan(0);
      expect(["clear", "review", "held", "waiting", "info"]).toContain(reason.tone);
    }
  });
});

describe("keyboard selection", () => {
  it("moves down with j and the arrow, up with k and the arrow", () => {
    expect(moveSelection(0, "j", 5)).toBe(1);
    expect(moveSelection(0, "ArrowDown", 5)).toBe(1);
    expect(moveSelection(3, "k", 5)).toBe(2);
    expect(moveSelection(3, "ArrowUp", 5)).toBe(2);
  });

  it("stops at both ends and starts at the first row from no selection", () => {
    expect(moveSelection(4, "j", 5)).toBe(4);
    expect(moveSelection(0, "k", 5)).toBe(0);
    expect(moveSelection(-1, "j", 5)).toBe(0);
    expect(moveSelection(-1, "k", 5)).toBe(0);
  });

  it("ignores other keys and empty lists", () => {
    expect(moveSelection(2, "x", 5)).toBe(2);
    expect(moveSelection(2, "j", 0)).toBe(0);
  });

  it("knows which keys the queue handles", () => {
    expect(["j", "k", "Enter"].every(isQueueKey)).toBe(true);
    expect(isQueueKey("a")).toBe(false);
  });
});
