import { UNKNOWN_CLOSING_DATE } from "@clearfile/core";
import { createDemoRuntime, DEMO_NOW } from "@clearfile/workflows";
import { beforeAll, describe, expect, it } from "vitest";
import { playMorning } from "./runtime";
import { buildTodayView, isMine, todayStats, upcomingClosings } from "./today-view";
import { overnightEvents } from "./workspace/activity";
import { listFileCards } from "./workspace/file-model";
import { buildQueueItems } from "./workspace/queue-model";

let rt: Awaited<ReturnType<typeof playMorning>>;
beforeAll(async () => {
  rt = await playMorning(createDemoRuntime({ env: {} }));
});

const view = (role: "processor" | "closer" | "manager") => {
  const actor = rt.actAs(role);
  return buildTodayView({
    now: DEMO_NOW,
    files: listFileCards(rt.ctx),
    items: buildQueueItems(rt.ctx),
    overnight: overnightEvents(rt.ctx),
    actor,
  });
};

describe("isMine", () => {
  it("is what the person's role owns, or everything for a manager", () => {
    const item = buildQueueItems(rt.ctx).find((i) => i.ownerRole === "processor");
    expect(item).toBeDefined();
    if (item === undefined) return;
    expect(isMine(item, "processor")).toBe(true);
    expect(isMine(item, "closer")).toBe(false);
    expect(isMine(item, "manager")).toBe(true);
  });
});

describe("buildTodayView", () => {
  it("greets the person by first name and counts only their items", () => {
    const closer = view("closer");
    expect(closer.greeting).toBe("Good morning, Cleo");
    expect(closer.subtitle).toMatch(/^One thing needs you/);
    expect(view("processor").greeting).toBe("Good morning, Pat");
    expect(view("manager").subtitle).toMatch(/things need you/);
  });

  it("lists every open item, risks before approvals", () => {
    const today = view("closer");
    expect(today.rows).toHaveLength(today.counts.all);
    expect(today.rows[0]?.group).toBe("risk");
    expect(today.today).toBe("Thu, Dec 17");
  });

  it("shows what the assistant did overnight, with times and no date prefix", () => {
    const today = view("closer");
    expect(today.overnight.length).toBeGreaterThan(0);
    expect(today.overnight[0]?.stamp).toMatch(/^\d{1,2}:\d{2} (am|pm)$/);
  });

  it("says plainly when nothing needs the person", () => {
    const today = buildTodayView({
      now: DEMO_NOW,
      files: [],
      items: [],
      overnight: [],
      actor: { name: "Cleo Closer", role: "closer" },
    });
    expect(today.subtitle).toBe("Nothing needs you right now. Everything is running on its own.");
    expect(today.closings).toEqual([]);
  });
});

describe("todayStats and upcomingClosings", () => {
  it("counts files closing within two weeks and the waiting follow-ups", () => {
    const stats = todayStats(listFileCards(rt.ctx), DEMO_NOW, buildQueueItems(rt.ctx), "manager");
    expect(stats.map((s) => s.label)).toEqual([
      "Needs you",
      "Closing soon",
      "Waiting on others",
      "Clear to close",
    ]);
    expect(stats[1]?.value).toBe(3);
    expect(stats[1]?.hint).toBe("None blocked");
  });

  it("lists the next closings soonest first and limits them", () => {
    const rows = upcomingClosings(listFileCards(rt.ctx), DEMO_NOW, 2);
    expect(rows.map((r) => r.address)).toEqual(["123 Maple St", "48 Oak Ave"]);
    expect(rows[0]).toMatchObject({ month: "DEC", day: "22" });
  });

  it("never ranks or counts a file with no closing date as closing soon", () => {
    const files = listFileCards(rt.ctx).map((f) =>
      f.id === "file-123-maple" ? { ...f, closesOn: UNKNOWN_CLOSING_DATE } : f,
    );
    expect(todayStats(files, DEMO_NOW, [], "manager")[1]?.value).toBe(2);
    const rows = upcomingClosings(files, DEMO_NOW, 10);
    expect(rows.map((r) => r.address)).not.toContain("123 Maple St");
    expect(rows.every((r) => r.month !== "DEC" || r.day !== "31")).toBe(true);
  });

  it("says how many closings are blocked by held money", () => {
    const files = listFileCards(rt.ctx).map((f) =>
      f.id === "file-123-maple" ? { ...f, status: { tone: "held" as const, label: "Held" } } : f,
    );
    expect(todayStats(files, DEMO_NOW, [], "closer")[1]?.hint).toBe("1 blocked");
  });
});
