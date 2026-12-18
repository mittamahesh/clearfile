import { createDemoRuntime } from "@clearfile/workflows";
import { beforeAll, describe, expect, it } from "vitest";
import { playMorning } from "../runtime";
import { closeQueueItem } from "./commands";
import { inboxDetail, inboxRows, OUTCOME_CHIPS } from "./inbox-model";

let rt: Awaited<ReturnType<typeof playMorning>>;
beforeAll(async () => {
  rt = await playMorning(createDemoRuntime({ env: {} }));
});

describe("inboxRows", () => {
  it("lists the overnight mail with an outcome chip, matched file and reason", () => {
    const rows = inboxRows(rt.ctx);
    expect(rows.map((r) => r.emailId).sort()).toEqual([
      "email-ambiguous-payoffs",
      "email-maple-payoff",
      "email-phishing-verify",
      "email-unrelated-vendor",
    ]);
    const payoff = rows.find((r) => r.emailId === "email-maple-payoff");
    expect(payoff).toMatchObject({
      outcome: "attached",
      chip: OUTCOME_CHIPS.attached,
      fileId: "file-123-maple",
      address: "123 Maple St",
      fileLabel: "123 Maple St",
      warnings: [],
    });
    expect(payoff?.reason).toBe('Address "123 Maple St" appears in the email.');
    const unmatched = rows.find((r) => r.emailId === "email-unrelated-vendor");
    expect(unmatched).toMatchObject({
      outcome: "needs-person",
      fileId: null,
      address: null,
      fileLabel: "Unmatched mail",
      reason: "The email does not clearly belong to one file, so a person decides.",
    });
  });

  it("warns about phishing and never lets the agent act on it", () => {
    const phishing = inboxRows(rt.ctx).find((r) => r.emailId === "email-phishing-verify");
    expect(phishing?.outcome).toBe("held");
    expect(phishing?.chip.tone).toBe("held");
    expect(phishing?.warnings).toEqual(["Looks like phishing. Do not click links or reply."]);
  });

  it("has a chip for every outcome", () => {
    expect(Object.keys(OUTCOME_CHIPS).sort()).toEqual(["attached", "held", "needs-person"]);
  });
});

describe("inboxDetail", () => {
  it("is null for an email that has not arrived", () => {
    expect(inboxDetail(rt.ctx, "email-birch-contract")).toBeNull();
  });

  it("shows what the agent decided and why, with the body and the candidates it weighed", () => {
    const detail = inboxDetail(rt.ctx, "email-maple-payoff");
    expect(detail).toMatchObject({
      outcome: "attached",
      fromName: expect.any(String),
      wasHeld: false,
    });
    expect(detail?.body).toMatch(/Maple/);
    expect(detail?.confidence).toBeGreaterThan(50);
    expect(detail?.reasons.length).toBeGreaterThan(0);
    expect(detail?.attachments.map((a) => a.name)).toContain("Payoff letter");
    expect(detail?.queueItem).toBeNull();
  });

  it("carries the recorded one-line summary of each email, not a placeholder", () => {
    expect(inboxDetail(rt.ctx, "email-unrelated-vendor")?.summary).toBe(
      "A vendor asks whether Maple Title handles commercial closings.",
    );
    const all = inboxRows(rt.ctx).map((r) => inboxDetail(rt.ctx, r.emailId)?.summary ?? "");
    for (const summary of all) expect(summary).not.toMatch(/synthetic/i);
  });

  it("links a held email to its queue item, and records who closed it and why", async () => {
    const other = await playMorning(createDemoRuntime({ env: {} }));
    const open = inboxDetail(other.ctx, "email-phishing-verify");
    expect(open?.wasHeld).toBe(true);
    expect(open?.queueItem).toMatchObject({ open: true, closedNote: null });
    closeQueueItem(other, other.actAs("manager"), open?.queueItem?.id ?? "", "Reported to IT.");
    expect(inboxDetail(other.ctx, "email-phishing-verify")?.queueItem).toMatchObject({
      open: false,
      closedNote: "Reported to IT.",
    });
  });

  it("lists the files an ambiguous email might belong to", () => {
    const detail = inboxDetail(rt.ctx, "email-ambiguous-payoffs");
    expect(detail?.candidates.length).toBeGreaterThan(0);
    expect(detail?.candidates[0]).toMatchObject({ address: expect.any(String) });
  });
});
