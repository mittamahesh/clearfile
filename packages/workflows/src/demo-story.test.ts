import { type AuditEvent, verifyChain } from "@clearfile/core";
import { getDocument } from "@clearfile/fixtures";
import { beforeAll, describe, expect, it } from "vitest";
import { attachmentFromFixture, fixtureMail } from "./adapters";
import { approveAndMarkSent, openDrafts, runChasing } from "./chasing";
import { startFile, uploadDocument } from "./intake";
import {
  approveRelease,
  evaluateFileRelease,
  recordCallBack,
  requestRelease,
  verifyNewInstructions,
} from "./money";
import { processDocument } from "./process-document";
import { processInbound } from "./process-inbound";
import { openQueue, type QueueEntry } from "./queue-sync";
import { resolveField, resolveReview } from "./review";
import { createDemoRuntime, type DemoRuntime } from "./runtime";
import { DEMO_NOW } from "./seed-data";
import { addCureCredit, buildSettlement } from "./settlement";

/**
 * The seven-step demo story (docs/product/build-plan.md, section 8), run on the messy demo
 * files with recorded model answers. No network, no API key, and nothing is ever sent: approved
 * messages go to an outbox and the money gate only says whether a person may be asked to release.
 * Read it top to bottom as the script of the demo. The steps share one workspace, in order.
 */
describe("the demo story", () => {
  let rt: DemoRuntime;
  const { BIRCH, MAPLE, OAK } = {
    BIRCH: "file-310-birch",
    MAPLE: "file-123-maple",
    OAK: "file-48-oak",
  };
  const item = (text: string): QueueEntry | undefined =>
    openQueue(rt.ctx).find((q) => q.reason.includes(text));
  const action = (name: string): AuditEvent[] =>
    rt.ctx.audit.list(rt.ctx.tenantId).filter((e) => e.action === name);

  beforeAll(() => {
    rt = createDemoRuntime({ env: {} });
  });

  it("starts offline on recorded answers, with Maple Title and its five files", () => {
    expect(rt.mode).toBe("recorded");
    expect(rt.ctx.store.tenants.get(rt.ctx.tenantId)?.name).toBe("Maple Title");
    expect(rt.ctx.store.files.list(rt.ctx.tenantId)).toHaveLength(5);
    expect(rt.ctx.deps.now()).toContain("2026-12-17");
  });

  describe("step 1: a contract for 310 Birch Ln arrives and is read; one field is ambiguous", () => {
    it("matches the email to 310 Birch Ln and attaches the contract", async () => {
      const record = await processInbound(
        rt.ctx,
        fixtureMail("email-birch-contract"),
        rt.transport,
      );
      expect(record.outcome).toBe("attached");
      expect(record.fileId).toBe(BIRCH);
      expect(rt.ctx.store.documents.get(rt.ctx.tenantId, "doc-contract-birch")?.fileId).toBe(BIRCH);
    });

    it("reads it three times and keeps the quote and page for what it is sure of", async () => {
      const read = await processDocument(rt.ctx, "doc-contract-birch", rt.transport);
      if (!read.ok) throw new Error(read.reason);
      const price = read.value.fields.purchase_price?.value;
      expect(price).toMatchObject({ value: "415000.00", status: "accepted", page: 1 });
      expect(price?.quote).toBe("Purchase price: $415,000.00");
      expect(read.value.reads.every((r) => r.ok)).toBe(true);
    });

    it("will not guess the closing date: two dates are printed, so it goes to a person", () => {
      const queued = item("closing_date");
      expect(queued).toMatchObject({ fileId: BIRCH, severity: "high" });
      expect(
        rt.ctx.ledger.readings["doc-contract-birch"]?.fields.closing_date?.value,
      ).toMatchObject({
        value: null,
        status: "unknown",
      });
    });

    it("lets the processor choose, and the choice is on the audit trail", () => {
      const pat = rt.actAs("processor");
      const chosen = resolveField(rt.ctx, pat, "doc-contract-birch", "closing_date", "2027-01-08");
      expect(chosen.ok).toBe(true);
      expect(item("closing_date")).toBeUndefined();
      expect(action("document.field-resolved")).toHaveLength(1);
    });
  });

  describe("step 2: the checklist builds itself and the first requests are drafted", () => {
    it("builds the checklist, and the contract already on file satisfies its line", () => {
      const built = startFile(rt.ctx, rt.actAs("processor"), BIRCH);
      if (!built.ok) throw new Error(built.reason);
      const byCode = Object.fromEntries(built.value.map((r) => [r.code, r.status]));
      expect(byCode["purchase-contract"]).toBe("satisfied");
      expect(byCode.commitment).toBe("open");
      expect(byCode["hoa-letter"]).toBe("open");
      expect(rt.ctx.store.files.get(rt.ctx.tenantId, BIRCH)?.stage).toBe("requirements");
    });

    it("drafts the first requests to the right people, and sends nothing", async () => {
      const made = await runChasing(rt.ctx, DEMO_NOW, rt.transport, {
        fileId: BIRCH,
        initialRequests: true,
      });
      expect(made.map((m) => m.requirementId).sort()).toEqual([
        `${BIRCH}:commitment`,
        `${BIRCH}:hoa-letter`,
      ]);
      expect(made.find((m) => m.requirementId.endsWith("hoa-letter"))?.to).toContain(
        "birchlane-hoa",
      );
      for (const draft of openDrafts(rt.ctx).filter((d) => d.fileId === BIRCH)) {
        expect(draft.status).toBe("draft");
      }
      expect(rt.outbox.sent).toHaveLength(0);
    });

    it("refuses to send until someone else approves, then sends through the outbox", async () => {
      const [pat, cleo] = [rt.actAs("processor"), rt.actAs("closer")];
      const drafts = openDrafts(rt.ctx).filter((d) => d.fileId === BIRCH);
      const alone = await approveAndMarkSent(
        rt.ctx,
        drafts[0]?.id ?? "",
        { requester: pat, approver: pat, sender: pat },
        rt.outbox,
      );
      expect(alone).toEqual({ ok: false, reason: "You cannot approve your own request" });
      expect(rt.outbox.sent).toHaveLength(0);
      for (const draft of drafts) {
        const sent = await approveAndMarkSent(
          rt.ctx,
          draft.id,
          { requester: pat, approver: cleo, sender: cleo },
          rt.outbox,
        );
        expect(sent.ok && sent.value.status).toBe("sent");
      }
      expect(rt.outbox.sent).toHaveLength(2);
    });
  });

  describe("step 3: the 123 Maple St payoff arrives, $1,900.18 above the estimate", () => {
    it("sorts the morning mail: matched, ambiguous, phishing and unrelated", async () => {
      const outcome = async (id: string) =>
        (await processInbound(rt.ctx, fixtureMail(id), rt.transport)).outcome;
      expect(await outcome("email-maple-payoff")).toBe("attached");
      expect(await outcome("email-ambiguous-payoffs")).toBe("needs-person");
      expect(await outcome("email-phishing-verify")).toBe("held");
      expect(await outcome("email-unrelated-vendor")).toBe("needs-person");
      const phishing = item("Possible phishing");
      expect(phishing).toMatchObject({ severity: "high", owner: "manager", fileId: "unfiled" });
      expect(phishing?.assigneeId).toBe(rt.users.manager.id);
      expect(item("Quick question on payoffs")).toMatchObject({
        severity: "high",
        owner: "processor",
      });
      // The inbox path attached nothing from the phishing email and sent nothing at all.
      expect(
        rt.ctx.store.documents.list(rt.ctx.tenantId).some((d) => d.id.includes("phishing")),
      ).toBe(false);
      expect(rt.outbox.sent).toHaveLength(2);
    });

    it("reads the payoff three times and shows the quote and page", async () => {
      const read = await processDocument(rt.ctx, "doc-payoff-maple", rt.transport);
      if (!read.ok) throw new Error(read.reason);
      const amount = read.value.fields.payoff_amount;
      expect(amount?.value).toMatchObject({ value: "212400.18", status: "accepted", page: 1 });
      expect(amount?.value.quote).toBe("Total payoff amount: $212,400.18");
      expect(amount?.ai.candidates).toHaveLength(3);
    });

    it("flags the $1,900.18 gap and the expiry to a person instead of accepting them", () => {
      expect(item("is $1,900.18 above the $210,500.00 estimate")).toMatchObject({
        fileId: MAPLE,
        severity: "high",
      });
      expect(item("good through Dec 21, 2026, 1 day before closing")).toBeDefined();
      const req = rt.ctx.store.requirements.get(rt.ctx.tenantId, `${MAPLE}:payoff-letter`);
      expect(req?.status).toBe("open");
    });

    it("sends a smudged routing number and a wrong per diem to a person, never guessing", async () => {
      await processInbound(rt.ctx, fixtureMail("email-cedar-payoff-by-loan"), rt.transport);
      await processInbound(rt.ctx, fixtureMail("email-elm-payoff"), rt.transport);
      await processDocument(rt.ctx, "doc-payoff-cedar", rt.transport);
      await processDocument(rt.ctx, "doc-payoff-elm", rt.transport);
      const routing = rt.ctx.ledger.readings["doc-payoff-cedar"]?.fields.routing_number;
      expect(routing?.value).toMatchObject({ value: null, status: "needs-human" });
      expect(routing?.ai.candidates.some((c) => !c.verified)).toBe(true);
      expect(item("routing_number")?.fileId).toBe("file-9-cedar");
      expect(item("Per diem $83.83 does not match $33.83")?.fileId).toBe("file-77-elm");
    });

    it("clears the Maple payoff once a person has reviewed both flags", () => {
      const cleo = rt.actAs("closer");
      for (const text of ["is $1,900.18 above", "good through Dec 21"]) {
        const found = item(text);
        expect(resolveReview(rt.ctx, cleo, found?.id ?? "", "Confirmed with the lender").ok).toBe(
          true,
        );
      }
      const req = rt.ctx.store.requirements.get(rt.ctx.tenantId, `${MAPLE}:payoff-letter`);
      expect(req).toMatchObject({ status: "satisfied", satisfiedByDocumentId: "doc-payoff-maple" });
    });
  });

  describe("step 4: the HOA is silent for five days, and a follow-up is drafted", () => {
    it("drafts a second request to the HOA, and only one per requirement", async () => {
      const first = await runChasing(rt.ctx, DEMO_NOW, rt.transport, { fileId: MAPLE });
      const hoa = first.find((c) => c.requirementId === `${MAPLE}:hoa-letter`);
      expect(hoa).toMatchObject({ level: 2, to: expect.stringContaining("maplecourt-hoa") });
      const draft = rt.ctx.store.drafts.get(rt.ctx.tenantId, hoa?.draftId ?? "");
      expect(draft).toMatchObject({ status: "draft" });
      expect(draft?.body).toContain("We first asked 5 days ago (2026-12-12)");
      const again = await runChasing(rt.ctx, DEMO_NOW, rt.transport, { fileId: MAPLE });
      expect(again.some((c) => c.requirementId === `${MAPLE}:hoa-letter`)).toBe(false);
    });

    it("needs an approval before it goes, and then it only reaches the outbox", async () => {
      const draft = openDrafts(rt.ctx).find((d) => d.to.includes("maplecourt-hoa"));
      const sent = await approveAndMarkSent(
        rt.ctx,
        draft?.id ?? "",
        {
          requester: rt.actAs("processor"),
          approver: rt.actAs("closer"),
          sender: rt.actAs("closer"),
        },
        rt.outbox,
      );
      expect(sent.ok).toBe(true);
      expect(rt.outbox.sent.at(-1)?.to).toContain("maplecourt-hoa");
    });

    it("escalates to the manager when it is still silent days later", async () => {
      const later = await runChasing(rt.ctx, "2026-12-20T09:00:00.000Z", rt.transport, {
        fileId: MAPLE,
      });
      const escalation = later.find((c) => c.requirementId === `${MAPLE}:hoa-letter`);
      expect(escalation).toMatchObject({ level: 3, to: expect.stringContaining("max@") });
      expect(item("still missing after two requests")?.owner).toBe("manager");
    });
  });

  describe("step 5: a wire change arrives by email, it is held, and the gate stays locked", () => {
    it("holds the change and puts it in front of the closer", async () => {
      const record = await processInbound(
        rt.ctx,
        fixtureMail("email-maple-wire-change"),
        rt.transport,
      );
      expect(record).toMatchObject({ outcome: "held", fileId: MAPLE });
      expect(record.classification).toMatchObject({ wireChange: true, hold: true });
      expect(item("Payment instructions changed by email")).toMatchObject({
        severity: "high",
        owner: "closer",
        assigneeId: rt.users.closer.id,
      });
    });

    it("reads the new instructions and the gate says no, naming the two accounts", async () => {
      await processDocument(rt.ctx, "doc-wire-maple-changed", rt.transport);
      const gate = evaluateFileRelease(rt.ctx, MAPLE);
      if (!gate.ok) throw new Error(gate.reason);
      expect(gate.value.decision.canRelease).toBe(false);
      expect(gate.value.requestedLastFour).toBe("4417");
      expect(gate.value.verifiedLastFour).toBe("9082");
      const names = gate.value.open.map((o) => o.check.name);
      expect(names).toEqual(
        expect.arrayContaining([
          "instructions-locked",
          "instructions-unchanged",
          "call-back-verified",
        ]),
      );
      expect(JSON.stringify(gate.value)).not.toMatch(/\d{9,}/);
    });
  });

  describe("step 6: on 48 Oak Ave the recording fees are $6.00 over the 10% limit", () => {
    beforeAll(async () => {
      await processInbound(rt.ctx, fixtureMail("email-oak-hoa"), rt.transport);
      await processInbound(rt.ctx, fixtureMail("email-oak-tax"), rt.transport);
      const added = uploadDocument(
        rt.ctx,
        rt.actAs("processor"),
        OAK,
        attachmentFromFixture(getDocument("doc-fees-oak")),
      );
      expect(added.ok).toBe(true);
      for (const id of ["doc-hoa-oak", "doc-tax-oak", "doc-fees-oak"]) {
        await processDocument(rt.ctx, id, rt.transport);
      }
    });

    it("shows $320.00 against $358.00, $6.00 over the $352.00 limit", () => {
      const view = buildSettlement(rt.ctx, OAK);
      if (!view.ok) throw new Error(view.reason);
      const fees = view.value.fees;
      expect(fees.tenPercent).toMatchObject({
        estimatedCents: 32_000,
        finalCents: 35_800,
        limitCents: 35_200,
        overCents: 600,
        overLimit: true,
      });
      expect(fees.display).toMatchObject({
        tenEstimated: "$320.00",
        tenFinal: "$358.00",
        tenLimit: "$352.00",
        tenOver: "$6.00",
        cureOutstanding: "$6.00",
      });
      expect(view.value.canSignOff).toBe(false);
      expect(view.value.signOffBlockers).toEqual([
        "Recording fees $358.00 are $6.00 over the 10% limit of $352.00: add a $6.00 credit.",
      ]);
    });

    it("adds a credit and the three-day clock does not restart", () => {
      const before = buildSettlement(rt.ctx, OAK);
      const credited = addCureCredit(rt.ctx, rt.actAs("closer"), OAK);
      if (!before.ok || !credited.ok) throw new Error("settlement failed");
      expect(credited.value.fees.cureOutstandingCents).toBe(0);
      expect(credited.value.canSignOff).toBe(true);
      expect(credited.value.clock).toEqual(before.value.clock);
      expect(credited.value.clock).toMatchObject({
        cdReceivedOn: "2026-12-16",
        earliestClosingDate: "2026-12-19",
        restartedByCredit: false,
      });
    });
  });

  describe("step 7: verify the wire by phone, a second person approves, the file clears", () => {
    it("will not verify without a call to a number already on the file", () => {
      const cleo = rt.actAs("closer");
      expect(verifyNewInstructions(rt.ctx, cleo, MAPLE).ok).toBe(false);
      // The number in the change email is not on the file, so the call does not count.
      recordCallBack(rt.ctx, cleo, MAPLE, "555-010-9999");
      const refused = verifyNewInstructions(rt.ctx, cleo, MAPLE);
      expect(refused).toEqual({
        ok: false,
        reason: "The number dialled is not a phone number kept on the file",
      });
      expect(
        evaluateFileRelease(rt.ctx, MAPLE).ok && evaluateFileRelease(rt.ctx, MAPLE),
      ).toMatchObject({
        value: { decision: { canRelease: false } },
      });
    });

    it("verifies by phone, then needs two approvers who did not prepare it", () => {
      const [pat, cleo, max] = [rt.actAs("processor"), rt.actAs("closer"), rt.actAs("manager")];
      const heldWire = () =>
        openQueue(rt.ctx).filter(
          (item) =>
            item.fileId === MAPLE &&
            (item.id.startsWith("queue:instructions-changed:") ||
              item.id === "queue:inbox:email-maple-wire-change"),
        );
      expect(heldWire().length).toBeGreaterThan(0);
      expect(recordCallBack(rt.ctx, cleo, MAPLE, "(555) 010-0142").ok).toBe(true);
      expect(heldWire().length).toBeGreaterThan(0); // a call alone does not clear the hold
      expect(verifyNewInstructions(rt.ctx, cleo, MAPLE).ok).toBe(true);
      expect(heldWire()).toEqual([]); // verified: Today no longer shows the held wire
      expect(requestRelease(rt.ctx, pat, MAPLE).ok).toBe(true);
      expect(approveRelease(rt.ctx, pat, MAPLE).ok).toBe(false);
      expect(approveRelease(rt.ctx, cleo, MAPLE).ok).toBe(true);
      const oneApprover = evaluateFileRelease(rt.ctx, MAPLE);
      expect(oneApprover.ok && oneApprover.value.decision.canRelease).toBe(false);
      expect(oneApprover.ok && oneApprover.value.open.map((o) => o.check.name)).toEqual([
        "dual-approval",
      ]);
      expect(approveRelease(rt.ctx, max, MAPLE).ok).toBe(true);
    });

    it("clears the file: every check passes, and still nothing has been sent", () => {
      const gate = evaluateFileRelease(rt.ctx, MAPLE);
      if (!gate.ok) throw new Error(gate.reason);
      expect(gate.value.decision.canRelease).toBe(true);
      expect(gate.value.decision.checks.map((c) => c.status)).toEqual(Array(7).fill("pass"));
      expect(gate.value.verifiedLastFour).toBe("4417");
      expect(rt.outbox.sent.every((m) => m.draftId.length > 0)).toBe(true);
    });
  });

  describe("at the end: the audit chain verifies", () => {
    it("is unbroken from the first event, and any edit to it is caught", () => {
      const events = rt.ctx.audit.list(rt.ctx.tenantId);
      expect(events.length).toBeGreaterThan(80);
      expect(verifyChain(events)).toEqual({ ok: true });
      expect(rt.ctx.audit.verify(rt.ctx.tenantId)).toEqual({ ok: true });
      const head = events.at(-1)?.hash ?? "";
      expect(verifyChain(events.slice(0, -1), { expectedHead: head })).toMatchObject({ ok: false });
      const forged = events.map((e) =>
        e.action === "money.instructions-verified" ? { ...e, after: "nothing to see" } : e,
      );
      expect(verifyChain(forged)).toMatchObject({ ok: false, reason: "event was edited" });
    });

    it("recorded every person's decision by name", () => {
      const actions = new Set(rt.ctx.audit.list(rt.ctx.tenantId).map((e) => e.action));
      for (const name of [
        "inbox.attached",
        "inbox.held",
        "inbox.needs-person",
        "document.read",
        "document.field-resolved",
        "requirement.satisfied",
        "chase.drafted",
        "approval.requested",
        "approval.recorded",
        "draft.sent",
        "settlement.cure-credit-added",
        "money.call-back-recorded",
        "money.instructions-verified",
      ]) {
        expect(actions.has(name), name).toBe(true);
      }
    });
  });
});
