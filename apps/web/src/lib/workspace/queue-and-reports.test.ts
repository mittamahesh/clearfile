import { UNKNOWN_CLOSING_DATE } from "@clearfile/core";
import { createDemoRuntime } from "@clearfile/workflows";
import { beforeAll, describe, expect, it } from "vitest";
import { primeDemo } from "../demo-prime";
import { playMorning } from "../runtime";
import { approveFollowUp, closeQueueItem, readSampleContract, simulateInbound } from "./commands";
import { fileCommands, navBadges } from "./nav-model";
import { approverFor, buildQueueItems } from "./queue-model";
import { ageBucket, buildReports, readsSentence } from "./reports-model";
import { permissionRows, rulesInForce } from "./settings-model";

let rt: Awaited<ReturnType<typeof playMorning>>;
beforeAll(async () => {
  rt = await playMorning(createDemoRuntime({ env: {} }));
});

describe("buildQueueItems for a file with no closing date", () => {
  it("gives a fee item no due date rather than the placeholder day", async () => {
    const fresh = createDemoRuntime({ env: {} });
    await primeDemo(fresh);
    const fees = buildQueueItems(fresh.ctx).find((i) => i.reason === "over-limit");
    if (fees === undefined) throw new Error("expected an over-limit item");
    expect(fees.dueAt).not.toBeNull();
    const file = fresh.ctx.store.files.get(fresh.ctx.tenantId, fees.fileId);
    if (!file) throw new Error("seed missing");
    fresh.ctx.store.files.put(fresh.ctx.tenantId, { ...file, closingDate: UNKNOWN_CLOSING_DATE });
    const after = buildQueueItems(fresh.ctx).find((i) => i.id === fees.id);
    expect(after?.dueAt).toBeNull();
  });
});

describe("buildQueueItems", () => {
  it("lists what waits on a person, with a reason, owner and a place to go", () => {
    const items = buildQueueItems(rt.ctx);
    expect(items).toHaveLength(10);
    const byId = (id: string) => items.find((i) => i.id === id);
    expect(byId("queue:inbox:email-phishing-verify")).toMatchObject({
      reason: "held",
      ownerRole: "manager",
      href: "/inbox?email=email-phishing-verify",
      actionLabel: "Review",
    });
    expect(byId("queue:flag:doc-payoff-maple:payoff-variance")).toMatchObject({
      reason: "mismatch",
      href: "/files/file-123-maple?doc=doc-payoff-maple#review",
    });
    expect(byId("queue:file-123-maple:hoa-letter")).toMatchObject({
      reason: "overdue",
      actionLabel: "Follow up",
    });
    expect(items.find((i) => i.reason === "approve")).toMatchObject({
      ownerName: "Cleo Closer",
      href: "/files/file-123-maple#follow-ups",
      actionLabel: "Approve",
    });
  });

  it("writes dates as people do inside a reason", () => {
    const hoa = buildQueueItems(rt.ctx).find((i) => i.id === "queue:file-123-maple:hoa-letter");
    expect(hoa?.summary).not.toMatch(/\d{4}-\d{2}-\d{2}/);
  });

  it("raises a choice for a person when the three reads cannot settle a value", async () => {
    const other = await playMorning(createDemoRuntime({ env: {} }));
    await readSampleContract(other, other.actAs("processor"));
    const items = buildQueueItems(other.ctx);
    const choose = items.find((i) => i.reason === "choose");
    expect(choose?.summary).toMatch(/Closing date on the purchase contract needs your choice/);
    expect(choose?.href).toBe("/files/file-310-birch?doc=doc-contract-birch#review");
    expect(items.find((i) => i.reason === "new-file")).toMatchObject({
      fileId: "file-310-birch",
      href: "/files/new?file=file-310-birch",
      actionLabel: "Confirm",
    });
  });

  it("sends a held payment change to the money gate and shows it once", async () => {
    const other = await playMorning(createDemoRuntime({ env: {} }));
    await simulateInbound(other, other.actAs("processor"), "email-maple-wire-change");
    const held = buildQueueItems(other.ctx).filter(
      (i) => i.fileId === "file-123-maple" && i.reason === "held",
    );
    expect(held.length).toBeGreaterThan(0);
    expect(held.every((i) => i.href === "/money")).toBe(true);
    expect(held.filter((i) => i.id.startsWith("queue:instructions-changed:"))).toHaveLength(0);
  });

  it("drops an item once someone closes it, and an approved draft", async () => {
    const other = await playMorning(createDemoRuntime({ env: {} }));
    const before = buildQueueItems(other.ctx).length;
    closeQueueItem(other, other.actAs("closer"), "queue:inbox:email-unrelated-vendor", "Not ours");
    expect(buildQueueItems(other.ctx)).toHaveLength(before - 1);
    const draft = buildQueueItems(other.ctx).find((i) => i.reason === "approve");
    await approveFollowUp(other, other.actAs("closer"), draft?.id.replace("draft:", "") ?? "");
    expect(buildQueueItems(other.ctx).some((i) => i.reason === "approve")).toBe(false);
  });

  it("finds an approver who did not write the draft", () => {
    const draft = [...rt.ctx.store.drafts.list(rt.ctx.tenantId)][0];
    expect(draft && approverFor(rt.ctx, draft)?.name).toBe("Cleo Closer");
  });
});

describe("navigation badges and palette", () => {
  it("counts items waiting and files held", () => {
    expect(navBadges(rt.ctx)).toEqual({ needYou: 10, held: 0 });
  });

  it("offers every file to the palette by address, with its people", () => {
    const commands = fileCommands(rt.ctx);
    expect(commands).toHaveLength(5);
    expect(commands[0]).toMatchObject({
      id: "file-file-123-maple",
      label: "123 Maple St",
      href: "/files/file-123-maple",
      group: "Files",
    });
    expect(commands[0]?.keywords).toMatch(/Rivera/);
  });
});

describe("reports", () => {
  it("counts files by stage in the team's words", () => {
    const reports = buildReports(rt.ctx);
    expect(reports.totalFiles).toBe(5);
    expect(reports.filesByStage.map((s) => s.stage)).toEqual([
      "Intake",
      "Requirements",
      "Commitment",
      "Chasing",
      "Settlement",
      "Ready to sign",
      "Money gate",
      "Post-closing",
    ]);
    expect(reports.filesByStage.reduce((n, s) => n + s.count, 0)).toBe(5);
  });

  it("ages every open item into one bucket and lists drafts waiting", () => {
    const reports = buildReports(rt.ctx);
    expect(reports.queueAges.reduce((n, b) => n + b.count, 0)).toBe(reports.queueTotal);
    expect(reports.drafts).toEqual([
      {
        id: expect.any(String),
        address: "123 Maple St",
        to: "Maple Court HOA Manager",
        subject: expect.stringMatching(/^Update needed/),
      },
    ]);
  });

  it("separates what three agreeing reads accepted from what a person had to settle", async () => {
    const reports = buildReports(rt.ctx);
    expect(reports.reads).toEqual({
      documents: 1,
      values: 7,
      byThreeReads: 7,
      byAPerson: 0,
      waitingForAPerson: 0,
    });
    expect(readsSentence(reports.reads)).toBe(
      "1 document read. 7 of 7 values were accepted because all three reads agreed.",
    );
    const other = await playMorning(createDemoRuntime({ env: {} }));
    expect(
      readsSentence(
        buildReports({ ...other.ctx, ledger: { ...other.ctx.ledger, readings: {} } }).reads,
      ),
    ).toBe("No document has been read yet.");
    await readSampleContract(other, other.actAs("processor"));
    expect(buildReports(other.ctx).reads.waitingForAPerson).toBe(1);
  });

  it("buckets ages the way the screen words them", () => {
    expect(ageBucket(null, "2026-12-17")).toBe("No date");
    expect(ageBucket("2026-12-20", "2026-12-17")).toBe("Not yet due");
    expect(ageBucket("2026-12-17", "2026-12-17")).toBe("Due today");
    expect(ageBucket("2026-12-15", "2026-12-17")).toBe("1 to 3 days late");
    expect(ageBucket("2026-12-01", "2026-12-17")).toBe("4 or more days late");
  });
});

describe("settings", () => {
  it("states the rules in force in plain words, with the AI mode", () => {
    const rules = rulesInForce(rt);
    expect(rules.map((r) => r.id)).toEqual([
      "tolerance-zero",
      "tolerance-ten",
      "clock",
      "payoff",
      "reads",
      "approval",
      "wire",
      "inbox",
      "ai",
    ]);
    expect(rules.find((r) => r.id === "clock")?.detail).toMatch(/3 business days/);
    expect(rules.find((r) => r.id === "ai")?.title).toBe("AI mode: recorded");
    expect(rules.find((r) => r.id === "payoff")?.detail).toMatch(/\$1,000\.00|\$[\d,]+\.\d\d/);
    expect(rules.find((r) => r.id === "inbox")?.detail).toMatch(/no way to reply/);
  });

  it("explains the live mode when the server is set to it", () => {
    const live = { ...rt, mode: "live" as const };
    expect(rulesInForce(live).find((r) => r.id === "ai")?.detail).toMatch(
      /never reaches the browser/,
    );
  });

  it("asks the real permission check who may do what", () => {
    const { roles, rows } = permissionRows(rt);
    expect(roles.slice(0, 3)).toEqual(["Processor", "Closer", "Manager"]);
    const audit = rows.find((r) => r.action === "Read and verify the audit trail");
    expect(audit?.can).toMatchObject({ Processor: false, Closer: true, Manager: true });
    const approve = rows.find((r) => r.action === "Approve a release of money");
    expect(approve?.can.Processor).toBe(false);
  });
});
