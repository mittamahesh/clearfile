import { describe, expect, it } from "vitest";
import { fixtureMail } from "./adapters";
import { processDocument } from "./process-document";
import { processInbound } from "./process-inbound";
import { openQueue } from "./queue-sync";
import { resolveField, resolveReview } from "./review";
import { createDemoRuntime } from "./runtime";

async function cedarReady() {
  const rt = createDemoRuntime({ env: {} });
  await processInbound(rt.ctx, fixtureMail("email-cedar-payoff-by-loan"), rt.transport);
  await processDocument(rt.ctx, "doc-payoff-cedar", rt.transport);
  return rt;
}

describe("resolveField", () => {
  it("lets a person supply a smudged routing number only if it passes the check digit", async () => {
    const rt = await cedarReady();
    const pat = rt.actAs("processor");
    expect(resolveField(rt.ctx, pat, "doc-payoff-cedar", "routing_number", "135792462")).toEqual({
      ok: false,
      reason: "That routing number fails its check digit",
    });
    const done = resolveField(
      rt.ctx,
      pat,
      "doc-payoff-cedar",
      "routing_number",
      " 135792461 ",
      "read it off the scan",
    );
    expect(done).toEqual({ ok: true, value: "135792461" });
    const field = rt.ctx.ledger.readings["doc-payoff-cedar"]?.fields.routing_number;
    expect(field?.value).toMatchObject({
      status: "accepted",
      value: "135792461",
      quote: "Entered by Pat Processor",
    });
    expect(field?.resolvedBy?.note).toBe("read it off the scan");
    expect(field?.ai.candidates.length).toBeGreaterThan(0);
    expect(openQueue(rt.ctx).some((q) => q.reason.includes("routing_number"))).toBe(false);
  });

  it("refuses an empty value, an unknown field, a client link and a bad shape", async () => {
    const rt = await cedarReady();
    const pat = rt.actAs("processor");
    const say = (user: typeof pat, field: string, value: string) =>
      resolveField(rt.ctx, user, "doc-payoff-cedar", field, value);
    expect(say(pat, "routing_number", "  ")).toMatchObject({ ok: false });
    expect(say(pat, "nope", "1")).toEqual({ ok: false, reason: "That field was not read" });
    expect(say(rt.users.client, "routing_number", "135792461")).toMatchObject({ ok: false });
    expect(say(pat, "payoff_amount", "lots")).toEqual({
      ok: false,
      reason: "Enter an amount like 212400.18",
    });
    expect(say(pat, "good_through_date", "2027-02-30")).toMatchObject({ ok: false });
    expect(say(pat, "account_last_four", "77")).toEqual({
      ok: false,
      reason: "Enter exactly four digits",
    });
    expect(resolveField(rt.ctx, pat, "missing-doc", "x", "1")).toMatchObject({ ok: false });
  });

  it("accepts plain text and good dates, amounts and last-four values", async () => {
    const rt = await cedarReady();
    const pat = rt.actAs("processor");
    for (const [field, value] of [
      ["payee_name", "Lakeside Federal"],
      ["good_through_date", "2027-01-12"],
      ["payoff_amount", "305112.37"],
      ["account_last_four", "7716"],
    ] as const) {
      expect(resolveField(rt.ctx, pat, "doc-payoff-cedar", field, value).ok).toBe(true);
    }
  });
});

describe("resolveReview", () => {
  it("closes a review item with a note, and refuses without one", async () => {
    const rt = await cedarReady();
    const cleo = rt.actAs("closer");
    const conflict = openQueue(rt.ctx).find((q) => q.reason.includes("routing_number"));
    expect(resolveReview(rt.ctx, cleo, conflict?.id ?? "", " ")).toEqual({
      ok: false,
      reason: "Closing an item needs a short note",
    });
    expect(resolveReview(rt.ctx, cleo, conflict?.id ?? "", "Called the lender").ok).toBe(true);
    expect(openQueue(rt.ctx).some((q) => q.id === conflict?.id)).toBe(false);
  });

  it("refuses an unknown item and a client link", async () => {
    const rt = await cedarReady();
    expect(resolveReview(rt.ctx, rt.actAs("closer"), "queue:nope", "x")).toEqual({
      ok: false,
      reason: "Queue item not found",
    });
    const any = openQueue(rt.ctx)[0]?.id ?? "";
    expect(resolveReview(rt.ctx, rt.users.client, any, "x").ok).toBe(false);
  });
});
