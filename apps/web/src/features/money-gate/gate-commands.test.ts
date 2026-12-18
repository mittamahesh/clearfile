import type { User } from "@clearfile/core";
import { createDemoRuntime, type DemoRuntime } from "@clearfile/workflows";
import { beforeEach, describe, expect, it } from "vitest";
import { primeDemo } from "../../lib/demo-prime";
import {
  approveAsActor,
  askForRelease,
  authoriseRelease,
  CALL_NOTED,
  isAuthorised,
  RELEASE_AUTHORISED,
  recordCall,
  verifyInstructions,
} from "./gate-commands";

const MAPLE = "file-123-maple";
const ON_FILE = "(555) 010-0142";

let rt: DemoRuntime;
beforeEach(async () => {
  rt = createDemoRuntime({ env: {} });
  await primeDemo(rt);
});

const events = (action: string) =>
  rt.ctx.audit.list(rt.ctx.tenantId).filter((e) => e.action === action);

/** Runs every step up to and including the request, as the demo story does. */
function requested(): void {
  expect(recordCall(rt, "closer", MAPLE, ON_FILE, "").ok).toBe(true);
  expect(verifyInstructions(rt, "closer", MAPLE).ok).toBe(true);
  expect(askForRelease(rt, "processor", MAPLE).ok).toBe(true);
}

/** Makes the closing clock impossible to compute: the gate must fail that check, not throw. */
function breakTheClock(): void {
  const facts = rt.ctx.ledger.facts[MAPLE];
  if (facts) facts.cdReceivedOn = "2101-01-01";
}

describe("recordCall", () => {
  it("will not record a blank number", () => {
    expect(recordCall(rt, "closer", MAPLE, "  ", "")).toEqual({
      ok: false,
      tone: "error",
      message: "Enter the number you dialled.",
    });
  });

  it("records a call to a number on file and keeps the note on the audit trail", () => {
    const result = recordCall(rt, "closer", MAPLE, ON_FILE, " Spoke with a payoff specialist ");
    expect(result).toMatchObject({ ok: true, tone: "success" });
    expect(events(CALL_NOTED).map((e) => e.after)).toEqual(["Spoke with a payoff specialist"]);
  });

  it("records a call to the number in the email, and says it does not count", () => {
    const result = recordCall(rt, "closer", MAPLE, "555-010-9999", "");
    expect(result.ok).toBe(false);
    expect(result.tone).toBe("warning");
    expect(result.message).toContain("not a phone number kept on the file");
    expect(events(CALL_NOTED)).toHaveLength(0);
  });

  it("still records the call when the closing clock cannot be computed", () => {
    breakTheClock();
    expect(recordCall(rt, "closer", MAPLE, ON_FILE, "").ok).toBe(true);
  });

  it("is refused for a file that is not there", () => {
    expect(recordCall(rt, "closer", "nope", ON_FILE, "").tone).toBe("error");
  });
});

describe("verifyInstructions", () => {
  it("refuses without a call, then verifies and shows only the last four digits", () => {
    const refused = verifyInstructions(rt, "closer", MAPLE);
    expect(refused).toMatchObject({ ok: false, tone: "error" });
    recordCall(rt, "closer", MAPLE, ON_FILE, "");
    const done = verifyInstructions(rt, "closer", MAPLE);
    expect(done).toMatchObject({ ok: true });
    expect(done.message).toContain("ending 4417");
    expect(done.message).not.toMatch(/\d{5,}/);
  });
});

describe("askForRelease", () => {
  it("waits until the other six checks pass", () => {
    const result = askForRelease(rt, "processor", MAPLE);
    expect(result.ok).toBe(false);
    expect(result.message).toMatch(/^Not yet\./);
  });

  it("asks once, and only once", () => {
    requested();
    expect(askForRelease(rt, "processor", MAPLE)).toMatchObject({
      ok: false,
      message: "A release has already been requested.",
    });
  });

  it("cannot be checked for a file that is not there", () => {
    expect(askForRelease(rt, "processor", "nope").message).toBe(
      "The release cannot be checked right now.",
    );
  });

  it("is held, naming the clock, when the closing clock cannot be computed", () => {
    recordCall(rt, "closer", MAPLE, ON_FILE, "");
    verifyInstructions(rt, "closer", MAPLE);
    breakTheClock();
    const asked = askForRelease(rt, "processor", MAPLE);
    expect(asked.ok).toBe(false);
    expect(asked.message).toMatch(/^Not yet\./);
  });

  it("is refused for a role that may not prepare a release", () => {
    recordCall(rt, "closer", MAPLE, ON_FILE, "");
    verifyInstructions(rt, "closer", MAPLE);
    const client: User = { ...rt.actAs("processor"), role: "client", fileId: MAPLE };
    const asClient = { ctx: rt.ctx, actAs: () => client };
    expect(askForRelease(asClient, "processor", MAPLE).ok).toBe(false);
  });
});

describe("approveAsActor", () => {
  it("never lets the requester approve, then needs two others", () => {
    requested();
    expect(approveAsActor(rt, "processor", MAPLE).ok).toBe(false);
    expect(approveAsActor(rt, "closer", MAPLE).message).toBe(
      "Cleo Closer approved. 1 of 2 so far.",
    );
    expect(approveAsActor(rt, "closer", MAPLE)).toMatchObject({
      ok: false,
      message: "You have already approved this",
    });
    expect(approveAsActor(rt, "manager", MAPLE).message).toBe(
      "Max Manager approved. Both approvals are in.",
    );
  });

  it("is refused before anything is requested", () => {
    expect(approveAsActor(rt, "manager", MAPLE)).toMatchObject({
      ok: false,
      message: "No release has been requested",
    });
  });
});

describe("authoriseRelease", () => {
  it("stays refused until every check passes", () => {
    expect(authoriseRelease(rt, "manager", MAPLE)).toMatchObject({
      ok: false,
      message: "Every check has to pass before a release can be authorised.",
    });
    expect(isAuthorised(rt, MAPLE)).toBe(false);
  });

  it("records the authorisation once, and says the bank portal sends the funds", () => {
    requested();
    approveAsActor(rt, "closer", MAPLE);
    approveAsActor(rt, "manager", MAPLE);
    expect(authoriseRelease(rt, "processor", MAPLE).message).toBe(
      "A processor cannot authorise a release.",
    );
    const done = authoriseRelease(rt, "manager", MAPLE);
    expect(done).toEqual({
      ok: true,
      tone: "success",
      message: "Release authorised. Funds are sent by the bank portal.",
    });
    expect(isAuthorised(rt, MAPLE)).toBe(true);
    expect(events(RELEASE_AUTHORISED)).toHaveLength(1);
    expect(authoriseRelease(rt, "manager", MAPLE).ok).toBe(false);
    expect(events(RELEASE_AUTHORISED)).toHaveLength(1);
    expect(rt.outbox.sent).toHaveLength(0);
  });

  it("does not let the person who prepared the release authorise it", () => {
    const tenantId = rt.ctx.tenantId;
    const dee: User = { id: "user-dee", tenantId, name: "Dee Manager", role: "manager" };
    rt.ctx.store.users.put(tenantId, dee);
    // Cleo prepares it. Max and Dee approve. Cleo is still not the one to authorise.
    const people = {
      ...rt,
      actAs: (role: "processor" | "closer" | "manager" | "client") =>
        role === "processor" ? dee : rt.actAs(role),
    };
    recordCall(people, "closer", MAPLE, ON_FILE, "");
    verifyInstructions(people, "closer", MAPLE);
    expect(askForRelease(people, "closer", MAPLE).ok).toBe(true);
    expect(approveAsActor(people, "manager", MAPLE).ok).toBe(true);
    expect(approveAsActor(people, "processor", MAPLE).ok).toBe(true);
    expect(authoriseRelease(people, "closer", MAPLE).message).toBe(
      "Cleo Closer prepared this release, so someone else has to authorise it.",
    );
    expect(authoriseRelease(people, "manager", MAPLE).ok).toBe(true);
  });
});
