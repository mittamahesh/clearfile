import { createDemoRuntime } from "@clearfile/workflows";
import { describe, expect, it } from "vitest";
import { primeDemo } from "../../lib/demo-prime";
import { addCredit } from "./credit-command";

describe("addCredit", () => {
  it("adds the $6.00 credit and says the clock did not restart", async () => {
    const rt = createDemoRuntime({ env: {} });
    await primeDemo(rt);
    expect(addCredit(rt, "closer", "file-48-oak")).toEqual({
      ok: true,
      tone: "success",
      message:
        "Credit of $6.00 added. The three-day clock did not restart: the earliest closing date is still Dec 19, 2026.",
    });
    expect(addCredit(rt, "closer", "file-48-oak")).toMatchObject({
      ok: false,
      message: "No tolerance credit is owed",
    });
  });

  it("is refused for a file that is not there", async () => {
    const rt = createDemoRuntime({ env: {} });
    expect(addCredit(rt, "closer", "nope").ok).toBe(false);
  });

  it("leaves out the date when the clock has not started", async () => {
    const rt = createDemoRuntime({ env: {} });
    await primeDemo(rt);
    const facts = rt.ctx.ledger.facts["file-48-oak"];
    if (facts) facts.cdReceivedOn = null;
    expect(addCredit(rt, "closer", "file-48-oak").message).toBe(
      "Credit of $6.00 added. The three-day clock did not restart.",
    );
  });
});
