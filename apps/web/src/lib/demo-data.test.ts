import { describe, expect, it } from "vitest";
import { checklistAt } from "./demo/file-extras";
import {
  CURRENT_USER,
  FILES,
  fileById,
  memberById,
  OVERNIGHT,
  QUEUE_ITEMS,
  SAMPLE_INTAKE,
  TEAM,
  TENANT,
} from "./demo-data";
import { STAGE_STEPS, stageLabel } from "./stages";

describe("demo data", () => {
  it("is for Maple Title and signed in as Dana Kim", () => {
    expect(TENANT.name).toBe("Maple Title");
    expect(CURRENT_USER).toEqual({ id: "dana", name: "Dana Kim", role: "Closer" });
    expect(memberById("sam")?.name).toBe("Sam Ortiz");
    expect(memberById("nobody")).toBeUndefined();
  });

  it("has unique file ids that are safe in a URL", () => {
    const ids = FILES.map((f) => f.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(/^[a-z0-9-]+$/);
    expect(fileById("123-maple-st")?.address).toBe("123 Maple St");
    expect(fileById("missing")).toBeUndefined();
  });

  it("gives every file a real owner and a stage the stepper knows", () => {
    for (const file of FILES) {
      expect(TEAM.some((m) => m.id === file.ownerId)).toBe(true);
      expect(file.stageIndex).toBeGreaterThanOrEqual(0);
      expect(file.stageIndex).toBeLessThan(STAGE_STEPS.length);
    }
  });

  it("points every queue item at a real file, owner and screen", () => {
    for (const item of QUEUE_ITEMS) {
      expect(fileById(item.fileId)).toBeDefined();
      expect(memberById(item.ownerId)).toBeDefined();
      expect(item.href.startsWith("/")).toBe(true);
    }
  });

  it("keeps money as whole cents", () => {
    for (const file of FILES) {
      if (!file.review) continue;
      expect(Number.isInteger(file.review.totalCents)).toBe(true);
      expect(Number.isInteger(file.review.estimateCents)).toBe(true);
    }
  });

  it("has overnight events with times on the demo day", () => {
    expect(OVERNIGHT.length).toBeGreaterThan(0);
    for (const event of OVERNIGHT) expect(event.at.startsWith("2026-12-17")).toBe(true);
  });

  it("flags exactly one intake field for a person's choice", () => {
    expect(SAMPLE_INTAKE.fields.filter((f) => f.choices)).toHaveLength(1);
  });

  it("uses only synthetic phone numbers", () => {
    expect(TENANT.phone).toMatch(/^\(512\) 555-01\d\d$/);
  });
});

describe("stages", () => {
  it("names the eight stages in order", () => {
    expect(STAGE_STEPS.map((s) => s.label)).toEqual([
      "Intake",
      "Requirements",
      "Commitment",
      "Chasing",
      "Settlement",
      "Ready to sign",
      "Money gate",
      "Post-closing",
    ]);
    expect(stageLabel(3)).toBe("Chasing");
    expect(stageLabel(99)).toBe("Unknown");
  });
});

describe("checklistAt", () => {
  it("finishes the first items, opens the next one and leaves the rest waiting", () => {
    const list = checklistAt(2, "Requested Dec 15");
    expect(list.map((r) => r.state)).toEqual([
      "done",
      "done",
      "waiting",
      "waiting",
      "waiting",
      "waiting",
    ]);
    expect(list[2]?.note).toBe("Requested Dec 15");
    expect(list[3]?.note).toBeUndefined();
  });

  it("is all done when everything is finished", () => {
    expect(checklistAt(6, "").every((r) => r.state === "done")).toBe(true);
  });
});
