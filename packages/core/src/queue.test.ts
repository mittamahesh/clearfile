import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { applyDocuments, buildChecklist, confirmRequirement } from "./checklist";
import { UNKNOWN_CLOSING_DATE } from "./dates";
import { buildQueue, detectConflicts, type NamedExtraction, rankQueue } from "./queue";
import { type QueueItem, type Requirement, SEVERITIES } from "./schemas";
import { makeDocument, makeFile } from "./testing";

const file = makeFile({ closingDate: "2026-03-20" });

function value(
  status: "accepted" | "needs-human" | "unknown",
  v: string | number | null,
): NamedExtraction["value"] {
  return { value: v, quote: v === null ? "" : String(v), page: 1, status };
}
const ex = (
  field: string,
  doc: string,
  v: NamedExtraction["value"],
  fileId = "file-maple",
): NamedExtraction => ({
  tenantId: "tenant-a",
  fileId,
  field,
  documentId: doc,
  value: v,
});

describe("buildQueue", () => {
  it("queues every unresolved requirement and none of the resolved", () => {
    const reqs = applyDocuments(buildChecklist(file), [makeDocument()]);
    const items = buildQueue(file, reqs, [], "2026-03-01T08:00:00.000Z");
    expect(items.some((i) => i.source.id === "file-maple:payoff-letter")).toBe(false);
    expect(items).toHaveLength(reqs.filter((r) => r.status === "open").length);
  });

  it("rates overdue items high, and critical in the last three days before closing", () => {
    const reqs = buildChecklist(file);
    const early = buildQueue(file, reqs, [], "2026-03-10T08:00:00.000Z");
    expect(early.find((i) => i.source.id === "file-maple:purchase-contract")?.severity).toBe(
      "high",
    );
    const late = buildQueue(file, reqs, [], "2026-03-18T08:00:00.000Z");
    expect(late.find((i) => i.source.id === "file-maple:purchase-contract")?.severity).toBe(
      "critical",
    );
  });

  it("never counts a file with no closing date as closing soon", () => {
    const unknown = makeFile({ closingDate: UNKNOWN_CLOSING_DATE });
    const first = buildChecklist(file)[0] as Requirement;
    const overdue = { ...first, dueAt: "2026-03-10" };
    const items = buildQueue(unknown, [overdue], [], "2026-03-19T08:00:00.000Z");
    expect(items[0]?.severity).toBe("high");
    const conflict = detectConflicts([
      ex("closing_date", "d1", value("accepted", "2026-03-20")),
      ex("closing_date", "d2", value("accepted", "2026-03-21")),
    ]);
    const withConflict = buildQueue(unknown, [], conflict, "2026-03-19T08:00:00.000Z");
    expect(withConflict[0]?.severity).toBe("high");
  });

  it("rates items due within two days medium, and later ones low", () => {
    const reqs = buildChecklist(file);
    const items = buildQueue(file, reqs, [], "2026-02-26T08:00:00.000Z");
    expect(items.find((i) => i.source.id === "file-maple:commitment")?.severity).toBe("medium");
    expect(items.find((i) => i.source.id === "file-maple:closing-attendees")?.severity).toBe("low");
    expect(items.find((i) => i.source.id === "file-maple:commitment")?.reason).toContain(
      "Still needed by",
    );
  });

  it("turns conflicts into queue items", () => {
    const conflicts = detectConflicts([
      ex("closing date", "d1", value("accepted", "2026-03-20")),
      ex("closing date", "d2", value("accepted", "2026-03-27")),
    ]);
    const items = buildQueue(file, [], conflicts, "2026-03-01T08:00:00.000Z");
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      severity: "high",
      owner: "processor",
      dueAt: null,
      source: { type: "conflict" },
    });
    const late = buildQueue(file, [], conflicts, "2026-03-19T08:00:00.000Z");
    expect(late[0]?.severity).toBe("critical");
  });

  it("ignores requirements and conflicts that belong to another file or tenant", () => {
    const reqs = buildChecklist(makeFile({ id: "file-other" }));
    const conflicts = detectConflicts([ex("x", "d1", value("unknown", null), "file-other")]);
    expect(buildQueue(file, reqs, conflicts, "2026-03-18T08:00:00.000Z")).toEqual([]);
  });

  it("does not queue a confirmed manual requirement", () => {
    const reqs = buildChecklist(file).map((r) =>
      r.code === "closing-attendees" ? confirmRequirement(r) : r,
    );
    const items = buildQueue(file, reqs, [], "2026-03-01T08:00:00.000Z");
    expect(items.some((i) => i.source.id.endsWith("closing-attendees"))).toBe(false);
  });
});

describe("detectConflicts", () => {
  it("agrees when accepted values match", () => {
    expect(
      detectConflicts([
        ex("payoff", "d1", value("accepted", 100)),
        ex("payoff", "d2", value("accepted", 100)),
      ]),
    ).toEqual([]);
  });

  it("flags disagreement", () => {
    const [c] = detectConflicts([
      ex("payoff", "d1", value("accepted", 100)),
      ex("payoff", "d2", value("accepted", 101)),
    ]);
    expect(c?.reason).toBe("payoff: documents disagree (100 vs 101)");
    expect(c?.id).toBe("conflict:file-maple:payoff");
  });

  it("treats unknown and needs-human reads as unresolved, never as zero", () => {
    expect(detectConflicts([ex("payoff", "d1", value("unknown", null))])).toHaveLength(1);
    expect(
      detectConflicts([
        ex("payoff", "d1", value("accepted", 100)),
        ex("payoff", "d2", value("needs-human", 100)),
      ]),
    ).toHaveLength(1);
  });

  it("keeps fields and files apart", () => {
    const out = detectConflicts([
      ex("a", "d1", value("accepted", 1)),
      ex("b", "d1", value("accepted", 2)),
      ex("a", "d2", value("accepted", 3), "file-other"),
    ]);
    expect(out).toEqual([]);
  });
});

describe("rankQueue", () => {
  const item = (id: string, severity: QueueItem["severity"], dueAt: string | null): QueueItem => ({
    id,
    tenantId: "tenant-a",
    fileId: "f",
    reason: id,
    severity,
    owner: "processor",
    dueAt,
    source: { type: "requirement", id },
  });

  it("sorts by severity, then due date, then id, with no date last", () => {
    const ranked = rankQueue([
      item("e", "low", "2026-03-01"),
      item("d", "high", null),
      item("c", "high", "2026-03-05"),
      item("b", "critical", "2026-03-09"),
      item("a", "high", "2026-03-05"),
      item("f", "high", "2026-03-02"),
      item("g", "high", null),
    ]);
    expect(ranked.map((i) => i.id)).toEqual(["b", "f", "a", "c", "d", "g", "e"]);
  });

  it("treats identical items as equal", () => {
    expect(rankQueue([item("a", "low", null), item("a", "low", null)])).toHaveLength(2);
  });

  it("does not change its input", () => {
    const input = [item("b", "low", null), item("a", "critical", null)];
    rankQueue(input);
    expect(input.map((i) => i.id)).toEqual(["b", "a"]);
  });

  it("property: severity never goes up as you move down the list", () => {
    const arb = fc.record({
      id: fc.string({ minLength: 1 }),
      severity: fc.constantFrom(...SEVERITIES),
      dueAt: fc.option(fc.constantFrom("2026-03-01", "2026-03-02", "2026-04-01"), { nil: null }),
    });
    fc.assert(
      fc.property(fc.array(arb), (rows) => {
        const ranked = rankQueue(rows.map((r) => item(r.id, r.severity, r.dueAt)));
        const ranks = ranked.map((r) => SEVERITIES.indexOf(r.severity));
        return (
          ranked.length === rows.length &&
          ranks.every((r, i) => i === 0 || (ranks[i - 1] as number) <= r)
        );
      }),
    );
  });
});
