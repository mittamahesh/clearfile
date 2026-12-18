import { checkRoutingNumber } from "@clearfile/rules";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { evaluateRelease } from "./evaluate-release";
import { cleanRelease, isHoliday, VALID_ROUTING, wireChangeScenario } from "./scenario";
import { CHECK_NAMES, type ReleaseInput } from "./types";

const names = (input: ReleaseInput) => evaluateRelease(input).checks.map((c) => c.name);
const statusOf = (input: ReleaseInput, name: (typeof CHECK_NAMES)[number]) =>
  evaluateRelease(input).checks.find((c) => c.name === name)?.status;

describe("evaluateRelease", () => {
  it("reports every named check, in order, and releases only when all pass", () => {
    const decision = evaluateRelease(cleanRelease());
    expect(decision.checks.map((c) => c.name)).toEqual([...CHECK_NAMES]);
    expect(decision.checks.every((c) => c.status === "pass")).toBe(true);
    expect(decision.canRelease).toBe(true);
  });

  it("demo: account ending 4417 against verified 9082 is held, and canRelease stays false", () => {
    const decision = evaluateRelease(wireChangeScenario());
    expect(decision.canRelease).toBe(false);
    const by = Object.fromEntries(decision.checks.map((c) => [c.name, c]));
    expect(by["instructions-locked"]?.status).toBe("held");
    expect(by["instructions-locked"]?.detail).toContain(
      "account ending 4417 differs from verified account ending 9082",
    );
    expect(by["instructions-unchanged"]?.status).toBe("held");
    // Everything else passes, and the gate is still closed.
    for (const name of [
      "routing-number-valid",
      "call-back-verified",
      "dual-approval",
      "three-way-reconciliation",
      "cd-clock",
    ] as const) {
      expect(by[name]?.status).toBe("pass");
    }
  });

  it("returns a failing cd-clock check, and does not throw, for dates it cannot compute", () => {
    const input: ReleaseInput = {
      ...cleanRelease(),
      cdReceivedOn: "2100-12-30",
      consummationOn: "2101-01-15",
      isHoliday: () => true,
    };
    const decision = evaluateRelease(input);
    expect(statusOf(input, "cd-clock")).toBe("fail");
    expect(decision.canRelease).toBe(false);
  });

  it("never prints a full account number", () => {
    const text = JSON.stringify(evaluateRelease(wireChangeScenario()));
    expect(text).not.toContain("5550014417");
    expect(text).not.toContain("5550019082");
  });

  it("once a person re-verifies the new instructions by phone, the same file can release", () => {
    const changed = wireChangeScenario();
    const reverified: ReleaseInput = {
      ...changed,
      verified: { ...changed.requested, verifiedAt: "2026-03-12T14:05:00.000Z" },
    };
    expect(evaluateRelease(reverified).canRelease).toBe(true);
  });

  it("changed instructions are held even if everything else passes and a call was made earlier", () => {
    const changed = wireChangeScenario();
    expect(evaluateRelease({ ...changed, callBack: cleanRelease().callBack }).canRelease).toBe(
      false,
    );
    expect(statusOf({ ...changed, callBack: cleanRelease().callBack }, "call-back-verified")).toBe(
      "held",
    );
  });

  it("one approver can never release", () => {
    const one = { ...cleanRelease(), approvedBy: ["user-cleo"] };
    expect(statusOf(one, "dual-approval")).toBe("held");
    expect(evaluateRelease(one).canRelease).toBe(false);
    const self = { ...cleanRelease(), approvedBy: ["user-pat", "user-max"] };
    expect(evaluateRelease(self).canRelease).toBe(false);
  });

  it("a missing call-back, an out-of-balance book, or a short CD clock each stop release", () => {
    expect(evaluateRelease({ ...cleanRelease(), callBack: null }).canRelease).toBe(false);
    const off = {
      ...cleanRelease(),
      reconciliation: { bankCents: 1, bookCents: 2, subLedgerCents: 1 },
    };
    expect(evaluateRelease(off).canRelease).toBe(false);
    expect(evaluateRelease({ ...cleanRelease(), consummationOn: "2026-03-12" }).canRelease).toBe(
      false,
    );
    expect(evaluateRelease({ ...cleanRelease(), cdReceivedOn: null }).canRelease).toBe(false);
  });

  it("a missing digit is never guessed or completed", () => {
    const short = cleanRelease();
    short.requested = { ...short.requested, routingNumber: VALID_ROUTING.slice(1) };
    const decision = evaluateRelease(short);
    expect(decision.canRelease).toBe(false);
    expect(statusOf(short, "routing-number-valid")).toBe("fail");
    expect(short.requested.routingNumber).toBe(VALID_ROUTING.slice(1));
  });

  it("property: canRelease is true only if every independent invariant holds", () => {
    const text = fc.constantFrom("First Bank", "first  bank", "Other Bank");
    const account = fc.constantFrom("5550019082", "5550014417", "555001908");
    const routing = fc.constantFrom(VALID_ROUTING, "123456781", "12345678");
    const time = fc.constantFrom(
      "2026-03-10T15:00:00.000Z",
      "2026-03-12T09:30:00.000Z",
      "2026-03-13T09:30:00.000Z",
    );
    const person = fc.constantFrom("user-pat", "user-cleo", "user-max", "user-cora");
    const cents = fc.option(fc.constantFrom(100, 101), { nil: null });
    const day = fc.constantFrom(null, "2026-03-11", "2026-03-13", "2026-03-14", "2026-03-20");
    const arb = fc.record({
      payee: text,
      acct: account,
      rout: routing,
      changedAt: fc.option(time, { nil: null }),
      verifiedAt: time,
      call: fc.option(
        fc.record({ by: person, at: time, phone: fc.constantFrom("555-010-3000", "555-010-9999") }),
        { nil: null },
      ),
      approvers: fc.array(person, { maxLength: 4 }),
      bank: cents,
      book: cents,
      sub: cents,
      received: day,
      closing: day,
    });
    fc.assert(
      fc.property(arb, (r) => {
        const input: ReleaseInput = {
          requested: { payeeName: r.payee, routingNumber: r.rout, accountNumber: r.acct },
          verified: {
            payeeName: "First Bank",
            routingNumber: VALID_ROUTING,
            accountNumber: "5550019082",
            verifiedAt: r.verifiedAt,
          },
          instructionsChangedAt: r.changedAt,
          phonesOnFile: ["555-010-3000"],
          callBack:
            r.call === null
              ? null
              : { verifiedBy: r.call.by, phoneDialed: r.call.phone, at: r.call.at },
          preparedBy: "user-pat",
          approvedBy: r.approvers,
          reconciliation: { bankCents: r.bank, bookCents: r.book, subLedgerCents: r.sub },
          cdReceivedOn: r.received,
          consummationOn: r.closing,
          isHoliday,
        };
        const decision = evaluateRelease(input);
        expect(names(input)).toEqual([...CHECK_NAMES]);
        if (!decision.canRelease) return true;
        const same =
          r.payee.toLowerCase().replace(/\s+/g, " ") === "first bank" &&
          r.acct === "5550019082" &&
          r.rout === VALID_ROUTING;
        const distinct = new Set(r.approvers);
        return (
          same &&
          checkRoutingNumber(r.rout).valid &&
          (r.changedAt === null || r.changedAt <= r.verifiedAt) &&
          r.call !== null &&
          r.call.phone === "555-010-3000" &&
          (r.changedAt === null || r.call.at >= r.changedAt) &&
          distinct.size >= 2 &&
          !distinct.has("user-pat") &&
          r.bank !== null &&
          r.bank === r.book &&
          r.book === r.sub &&
          r.received !== null &&
          r.closing !== null &&
          r.closing >= "2026-03-14"
        );
      }),
      { numRuns: 2000 },
    );
  });

  it("property: changing the account to anything else is never released", () => {
    fc.assert(
      fc.property(
        fc.string({ minLength: 1 }).filter((s) => s.replace(/\s+/g, "") !== "5550019082"),
        (account) => {
          const input = cleanRelease();
          input.requested = { ...input.requested, accountNumber: account };
          return !evaluateRelease(input).canRelease;
        },
      ),
    );
  });

  it("property: with every other check clean, release matches the routing check digit", () => {
    fc.assert(
      fc.property(fc.stringMatching(/^\d{9}$/), (routing) => {
        const input = cleanRelease();
        input.requested = { ...input.requested, routingNumber: routing };
        input.verified = { ...input.requested, verifiedAt: "2026-03-10T15:00:00.000Z" };
        return evaluateRelease(input).canRelease === checkRoutingNumber(routing).valid;
      }),
    );
  });
});
