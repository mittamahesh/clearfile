import { UNKNOWN_CLOSING_DATE } from "@clearfile/core";
import { createDemoRuntime, DEMO_NOW } from "@clearfile/workflows";
import { beforeAll, describe, expect, it } from "vitest";
import { playMorning } from "./runtime";
import { buildStatusView, clientStepIndex, OFFICE_PHONE } from "./status-view";
import { buildFileDetail } from "./workspace/file-model";
import { closerOf } from "./workspace/team";

let rt: Awaited<ReturnType<typeof playMorning>>;
beforeAll(async () => {
  rt = await playMorning(createDemoRuntime({ env: {} }));
});

const viewOf = (fileId: string, now = DEMO_NOW) => {
  const file = buildFileDetail(rt.ctx, fileId);
  if (file === null) throw new Error("missing file");
  return buildStatusView(file, "Maple Title", closerOf(rt.ctx), now);
};

describe("clientStepIndex", () => {
  it("maps the eight stages onto five client steps", () => {
    expect([0, 1, 2, 3, 4, 5, 6, 7].map(clientStepIndex)).toEqual([0, 1, 1, 2, 3, 4, 4, 5]);
    expect(clientStepIndex(-1)).toBe(0);
  });
});

describe("a file with no closing date", () => {
  it("tells the client the date is not set yet, in the closing line and the signing step", () => {
    const fresh = createDemoRuntime({ env: {} });
    const file = fresh.ctx.store.files.get(fresh.ctx.tenantId, "file-123-maple");
    if (!file) throw new Error("seed missing");
    fresh.ctx.store.files.put(fresh.ctx.tenantId, {
      ...file,
      stage: "ready-to-sign",
      closingDate: UNKNOWN_CLOSING_DATE,
    });
    const detail = buildFileDetail(fresh.ctx, "file-123-maple");
    if (detail === null) throw new Error("missing file");
    const status = buildStatusView(detail, "Maple Title", closerOf(fresh.ctx), DEMO_NOW);
    expect(status.closingLine).toBe("Your closing date is not set yet");
    const signing = status.steps.find((s) => s.detail?.includes("signing date"));
    expect(signing?.detail).toBe(
      "Your signing date is not set yet. We will tell you as soon as it is.",
    );
    expect(JSON.stringify(status)).not.toMatch(/2099|Dec(ember)? 31/);
  });
});

describe("buildStatusView", () => {
  it("shows plain steps, the closing day and the one task the client has", () => {
    const status = viewOf("file-123-maple");
    expect(status.address).toBe("123 Maple St");
    expect(status.closingLine).toBe("Closing on Tuesday, December 22");
    expect(status.steps.map((s) => s.title)).toEqual([
      "Contract received",
      "Title search finished",
      "Collecting final documents",
      "Review your Closing Disclosure",
      "Sign and get your keys",
    ]);
    expect(status.current).toBe(2);
    expect(status.steps[0]?.detail).toBe("Received Dec 1");
    expect(status.tasks.map((t) => t.title)).toEqual(["Tell us who is coming to closing"]);
    expect(status.tasksIntro).toBe("One thing we need from you by Dec 20.");
    expect(status.closer).toEqual({ name: "Cleo Closer", firstName: "Cleo" });
    expect(status.phone).toBe(OFFICE_PHONE);
  });

  it("says closed once the day has passed, and when nothing is needed", () => {
    const later = viewOf("file-48-oak", "2026-12-30T09:00:00.000Z");
    expect(later.closingLine).toBe("Closed on Wednesday, December 23");
    expect(viewOf("file-310-birch").tasksIntro).toMatch(/^Nothing needed from you/);
  });

  it("never leaks internal stage names or staff-only fields", () => {
    for (const id of [
      "file-123-maple",
      "file-48-oak",
      "file-77-elm",
      "file-310-birch",
      "file-9-cedar",
    ]) {
      const text = JSON.stringify(viewOf(id));
      expect(text).not.toMatch(
        /money gate|chasing|queue|per diem|payoff|routing|account|three reads|Pat Processor|Max Manager|user-/i,
      );
    }
  });
});
