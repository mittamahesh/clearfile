import { describe, expect, it } from "vitest";
import { DEMO_NOW, FILES, QUEUE_ITEMS } from "./demo-data";
import { buildTodayView, todayStats, upcomingClosings } from "./today-view";

describe("buildTodayView", () => {
  const view = buildTodayView();

  it("greets Dana by time of day", () => {
    expect(view.greeting).toBe("Good morning, Dana");
  });

  it("says how many things need her and how many are due today", () => {
    expect(view.subtitle).toBe(
      "Five things need you, four due today. Everything else is running on its own.",
    );
  });

  it("ranks the queue with held money on top", () => {
    expect(view.rows[0]).toMatchObject({ reasonLabel: "Held", address: "123 Maple St" });
    expect(view.rows).toHaveLength(5);
    expect(view.counts).toEqual({ all: 5, approvals: 2, risks: 3 });
  });

  it("lists the handled-overnight events with plain times", () => {
    expect(view.overnight[0]).toMatchObject({ what: "Held a wire change", stamp: "6:12 am" });
  });

  it("uses the demo date", () => {
    expect(view.today).toBe("Thu, Dec 17");
    expect(DEMO_NOW).toBe("2026-12-17T08:30");
  });
});

describe("todayStats", () => {
  const stats = todayStats(FILES, DEMO_NOW);
  const byLabel = Object.fromEntries(stats.map((s) => [s.label, s]));

  it("derives every number from the files and queue", () => {
    expect(byLabel["Needs you"]).toMatchObject({ value: 5, hint: "2 approvals, 3 risks" });
    expect(byLabel["Closing soon"]).toMatchObject({ value: 5, hint: "1 blocked" });
    expect(byLabel["Clear to close"]?.value).toBe(2);
    expect(byLabel["Waiting on others"]?.value).toBeGreaterThan(0);
  });

  it("says none are blocked when nothing is", () => {
    const calm = FILES.filter((f) => f.closing.tone !== "held");
    expect(todayStats(calm, DEMO_NOW).find((s) => s.label === "Closing soon")?.hint).toBe(
      "None blocked",
    );
  });
});

describe("upcomingClosings", () => {
  it("lists the next four open closings, soonest first, and skips closed files", () => {
    const rows = upcomingClosings(FILES, DEMO_NOW);
    expect(rows.map((r) => r.address)).toEqual([
      "123 Maple St",
      "48 Oak Ave",
      "16 Sycamore Rd",
      "9 Cedar Ct",
    ]);
    expect(rows[0]).toMatchObject({ month: "DEC", day: "22", label: "Blocked", tone: "held" });
    expect(rows.map((r) => r.address)).not.toContain("62 Pine Hollow");
  });

  it("returns nothing when no file is open", () => {
    expect(upcomingClosings([], DEMO_NOW)).toEqual([]);
  });
});

describe("buildTodayView edge cases", () => {
  it("says so when nothing needs her", () => {
    const view = buildTodayView(DEMO_NOW, FILES, []);
    expect(view.subtitle).toBe("Nothing needs you right now. Everything is running on its own.");
    expect(view.rows).toEqual([]);
    expect(view.counts.all).toBe(0);
  });

  it("uses the singular for one item and leaves out due-today when none is", () => {
    const later = QUEUE_ITEMS.slice(0, 1).map((item) => ({ ...item, dueAt: "2026-12-21T09:00" }));
    expect(buildTodayView(DEMO_NOW, FILES, later).subtitle).toBe(
      "One thing needs you. Everything else is running on its own.",
    );
  });

  it("does not break when a queue item points at a file that is missing", () => {
    const row = buildTodayView(DEMO_NOW, [], QUEUE_ITEMS.slice(0, 1)).rows[0];
    expect(row).toMatchObject({ address: "Unknown file" });
    const orphan = QUEUE_ITEMS.slice(0, 1).map((item) => ({ ...item, ownerId: "ghost" }));
    expect(buildTodayView(DEMO_NOW, FILES, orphan).rows[0]?.owner).toBe("Unassigned");
  });
});
