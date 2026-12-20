import { buildSampleFile } from "@clearfile/fixtures";
import { createDemoRuntime, createSampleFile, openNewFile } from "@clearfile/workflows";
import { beforeAll, describe, expect, it } from "vitest";
import { playMorning } from "../runtime";
import { buildBrief } from ".";
import { readSchedule } from "./schedule";
import type { Brief, GateId } from "./types";

const stateOf = (brief: Brief, id: GateId) => brief.gates.find((g) => g.id === id);

describe("the sample file's brief", () => {
  let brief: Brief;
  beforeAll(async () => {
    const rt = createDemoRuntime({ env: {} });
    const made = await createSampleFile(
      rt.ctx,
      rt.actAs("processor"),
      buildSampleFile("2026-12-17"),
    );
    if (!made.ok) throw new Error(made.reason);
    const found = buildBrief(rt.ctx, made.value.fileId);
    if (found === null) throw new Error("no brief");
    brief = found;
  });

  it("is not ready, with the held wire first and in red", () => {
    expect(brief.headline).toMatchObject({
      kind: "not-ready",
      label: "Not ready: 6 things to fix",
      tone: "held",
    });
    expect(brief.headline.detail).toContain("The wire changed");
    expect(brief.next.map((s) => s.gateId)).toEqual(["wire", "payoff", "hoa"]);
    expect(brief.next[0]?.label).toContain("Phone the lender at 555-010-0188");
  });

  it("shows the payoff above the estimate with its quote and page", () => {
    const payoff = stateOf(brief, "payoff");
    expect(payoff).toMatchObject({ state: "needs-you", held: true });
    expect(payoff?.sentence).toContain("$203,917.46 (per diem $36.06, good through Dec 28)");
    expect(payoff?.sentence).toContain("$5,517.46 above the $198,400.00");
    expect(payoff?.evidence).toMatchObject({ page: 1, quote: "Total payoff amount: $203,917.46" });
  });

  it("holds the changed wire", () => {
    const wire = stateOf(brief, "wire");
    expect(wire).toMatchObject({ state: "needs-you", held: true });
    expect(wire?.sentence).toContain("account ending 2058");
    expect(wire?.sentence).toContain("ends in 7316");
  });

  it("shows the HOA balance, special assessment, fees, differing payee and manager, and the late letter", () => {
    const hoa = stateOf(brief, "hoa");
    expect(hoa?.state).toBe("needs-you");
    const text = hoa?.notes.map((n) => n.text).join("\n") ?? "";
    expect(hoa?.sentence).toContain(
      "$1,250.00 is due and unpaid, against one regular assessment of $250.00 a quarter",
    );
    expect(text).toContain("$1,800.00 approved for roof repairs");
    expect(text).toContain("Transfer and other fees total $375.00");
    expect(text).toContain("Payment addresses differ between documents. Verify by phone");
    expect(text).toContain("Manager names differ between documents. Verify by phone");
    expect(text).toContain("overdue since");
  });

  it("lists the commitment's open requirement and exception", () => {
    const title = stateOf(brief, "title");
    expect(title?.state).toBe("needs-you");
    expect(title?.sentence).toContain("1 requirement and 1 exception");
  });

  it("has clear liens and contract, and an unknown clock", () => {
    expect(stateOf(brief, "liens")?.state).toBe("clear");
    expect(stateOf(brief, "contract")?.state).toBe("clear");
    expect(stateOf(brief, "clock")?.state).toBe("not-seen");
    expect(stateOf(brief, "checklist")?.state).toBe("not-seen");
  });
});

describe("a file that has been started with nothing read", () => {
  it("says what is missing and is never ready", () => {
    const rt = createDemoRuntime({ env: {} });
    const made = openNewFile(rt.ctx, rt.actAs("processor"), {
      address: "27 Willow Court, Exampleton, TX 78999",
      parties: [],
      closingDate: "2027-02-12",
      origin: "typed",
    });
    if (!made.ok) throw new Error(made.reason);
    const brief = buildBrief(rt.ctx, made.value.fileId);
    expect(brief?.headline.kind).toBe("not-ready");
    expect(brief?.headline.label).toMatch(/^Not ready: \d+ things to fix$/);
    expect(brief?.gates.some((g) => g.state === "clear")).toBe(false);
    expect(brief?.gates.map((g) => g.sentence).join("\n")).toContain("No purchase contract");
    expect(buildBrief(rt.ctx, "nope")).toBeNull();
  });
});

describe("the demo's files", () => {
  it("never calls a file ready that has things unread", async () => {
    const rt = await playMorning(createDemoRuntime({ env: {} }));
    for (const file of rt.ctx.store.files.list(rt.ctx.tenantId)) {
      const brief = buildBrief(rt.ctx, file.id);
      expect(brief?.gates).toHaveLength(8);
      if (brief?.headline.kind === "ready") {
        expect(brief.gates.every((g) => g.state === "clear")).toBe(true);
      }
    }
  });
});

describe("readSchedule", () => {
  const page = (...lines: string[]) => lines;
  it("reads the numbered lines under each part, with their pages", () => {
    const found = readSchedule("d", [
      page("Schedule A", "1. Not this"),
      page(
        "Schedule B, Part I: Requirements",
        "1. Pay the loan.",
        "2) Record a release.",
        "Schedule B, Part II: Exceptions",
        "1. Easement.",
        "continuation text",
      ),
      page("Schedule C", "1. Not this either"),
    ]);
    expect(found?.requirements).toEqual([
      { text: "1. Pay the loan.", page: 2 },
      { text: "2) Record a release.", page: 2 },
    ]);
    expect(found?.exceptions).toEqual([{ text: "1. Easement.", page: 2 }]);
  });
  it("is unknown, not empty, when a heading is missing", () => {
    expect(readSchedule("d", [page("Schedule B, Part I: Requirements", "1. x")])).toBeNull();
    expect(readSchedule("d", [page("Schedule B, Part II: Exceptions")])).toBeNull();
    expect(readSchedule("d", [])).toBeNull();
  });
  it("reads none listed as nothing open", () => {
    const found = readSchedule("d", [
      page("Schedule B, Part I: Requirements", "None", "Schedule B, Part II: Exceptions", "None"),
    ]);
    expect(found).toEqual({ documentId: "d", requirements: [], exceptions: [] });
  });
});
