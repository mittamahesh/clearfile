import { createDemoRuntime } from "@clearfile/workflows";
import { describe, expect, it } from "vitest";
import { primeDemo } from "../../lib/demo-prime";
import { approveAsActor, askForRelease, recordCall, verifyInstructions } from "./gate-commands";
import { buildReleaseList, countReleases } from "./release-list";

describe("buildReleaseList", () => {
  it("lists every payoff, the held wire first", async () => {
    const rt = createDemoRuntime({ env: {} });
    await primeDemo(rt);
    const rows = buildReleaseList(rt, rt.actAs("closer"));
    expect(rows.map((r) => [r.address, r.status.label])).toEqual([
      ["123 Maple St", "Held"],
      ["77 Elm St", "Waiting for instructions"],
      ["9 Cedar Ct", "Waiting for instructions"],
    ]);
    expect(rows[0]).toMatchObject({
      slug: "123-maple-st",
      payee: "Harbor Mortgage Servicing",
      amount: "$212,438.60",
    });
    expect(rows[1]?.amount).toBe("Not confirmed");
    expect(countReleases(rows)).toEqual({ held: 1, needsApproval: 0, waiting: 2, ready: 0 });
  });

  it("moves Maple down the list as it clears", async () => {
    const rt = createDemoRuntime({ env: {} });
    await primeDemo(rt);
    recordCall(rt, "closer", "file-123-maple", "555-010-0142", "");
    verifyInstructions(rt, "closer", "file-123-maple");
    askForRelease(rt, "processor", "file-123-maple");
    approveAsActor(rt, "closer", "file-123-maple");
    approveAsActor(rt, "manager", "file-123-maple");
    const rows = buildReleaseList(rt, rt.actAs("manager"));
    expect(rows.at(-1)).toMatchObject({ address: "123 Maple St" });
    expect(countReleases(rows)).toMatchObject({ held: 0, ready: 1 });
  });

  it("lists a release whose clock cannot be computed, with that check failing", async () => {
    const rt = createDemoRuntime({ env: {} });
    await primeDemo(rt);
    const facts = rt.ctx.ledger.facts["file-123-maple"];
    if (facts) facts.cdReceivedOn = "2101-01-01";
    expect(buildReleaseList(rt, rt.actAs("closer")).map((r) => r.address)).toContain(
      "123 Maple St",
    );
  });
});
