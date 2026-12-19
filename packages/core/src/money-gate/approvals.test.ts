import { describe, expect, it } from "vitest";
import { checkCallBack, checkDualApproval, phoneIsOnFile, separationProblem } from "./approvals";
import { cleanRelease } from "./scenario";
import type { CallBackRecord } from "./types";

const base = cleanRelease();
const phones = base.phonesOnFile;
const call = base.callBack as CallBackRecord;

describe("call-back-verified", () => {
  it("is held when no call-back is recorded", () => {
    expect(checkCallBack(null, phones, null, []).status).toBe("held");
  });

  it("fails when no named person recorded it", () => {
    expect(checkCallBack({ ...call, verifiedBy: "  " }, phones, null, []).status).toBe("fail");
  });

  it("fails when the number dialled is not on the file, such as one from the email", () => {
    const c = checkCallBack({ ...call, phoneDialed: "555-010-9999" }, phones, null, []);
    expect(c.status).toBe("fail");
    expect(c.detail).toContain("not a phone number kept on the file");
  });

  it("fails a too-short number and ignores too-short numbers on the file", () => {
    expect(checkCallBack({ ...call, phoneDialed: "3000" }, ["3000"], null, []).status).toBe("fail");
    expect(checkCallBack(call, [], null, []).status).toBe("fail");
  });

  it("matches the number whatever punctuation is used", () => {
    expect(
      checkCallBack({ ...call, phoneDialed: "5550103000" }, ["(555) 010-3000"], null, []).status,
    ).toBe("pass");
  });

  it("is held when the call was made before the latest change", () => {
    expect(checkCallBack(call, phones, "2026-03-12T00:00:00.000Z", []).status).toBe("held");
  });

  it("passes when the call came at or after the latest change", () => {
    expect(checkCallBack(call, phones, "2026-03-10T15:00:00.000Z", []).status).toBe("pass");
    expect(checkCallBack(call, phones, "2026-03-01T00:00:00.000Z", []).status).toBe("pass");
  });

  it("fails when a time cannot be read", () => {
    expect(
      checkCallBack({ ...call, at: "later" }, phones, "2026-03-01T00:00:00.000Z", []).status,
    ).toBe("fail");
    expect(checkCallBack(call, phones, "earlier", []).status).toBe("fail");
  });
});

describe("phoneIsOnFile", () => {
  it("compares digits only, so the way a number is typed does not matter", () => {
    expect(phoneIsOnFile("(555) 010-0188", ["555-010-0188"])).toBe(true);
    expect(phoneIsOnFile("5550100188", ["(555) 010 0188"])).toBe(true);
    expect(phoneIsOnFile("555.010.0188", ["555-010-0188", "555-010-9999"])).toBe(true);
  });

  it("is false for a different number, a number too short to be one, and no numbers", () => {
    expect(phoneIsOnFile("555-010-9999", ["555-010-0188"])).toBe(false);
    expect(phoneIsOnFile("0188", ["0188"])).toBe(false);
    expect(phoneIsOnFile("555-010-0188", [])).toBe(false);
    expect(phoneIsOnFile("", [""])).toBe(false);
  });

  it("agrees with the call-back check for every spelling", () => {
    for (const typed of ["(555) 010-3000", "555 010 3000", "5550103000", "555-010-3001"]) {
      const gate =
        checkCallBack({ ...call, phoneDialed: typed }, phones, null, []).status === "pass";
      expect(phoneIsOnFile(typed, phones)).toBe(gate);
    }
  });
});

describe("dual-approval", () => {
  it("fails when the preparer is not named", () => {
    expect(checkDualApproval(" ", ["a", "b"]).status).toBe("fail");
  });

  it("fails when the preparer is among the approvers", () => {
    expect(checkDualApproval("p", ["p", "a"]).status).toBe("fail");
    expect(checkDualApproval("p", ["a", "b", "p"]).status).toBe("fail");
  });

  it("is held with fewer than two distinct approvers, counting a repeat only once", () => {
    expect(checkDualApproval("p", []).detail).toBe("0 of 2 approvers have approved");
    expect(checkDualApproval("p", ["a"]).status).toBe("held");
    expect(checkDualApproval("p", ["a", "a"]).detail).toBe("1 of 2 approvers have approved");
  });

  it("passes with two distinct approvers who are not the preparer", () => {
    expect(checkDualApproval("p", ["a", "b"]).status).toBe("pass");
    expect(checkDualApproval("p", ["a", "b", "c"]).status).toBe("pass");
  });
});

describe("the person who calls is not the person who entered what the call checks", () => {
  it("passes when someone else entered the number and the instructions", () => {
    expect(checkCallBack(call, phones, null, ["user-pat", "user-pat"]).status).toBe("pass");
    expect(separationProblem("user-cleo", ["user-pat"])).toBeNull();
    expect(separationProblem("user-cleo", [])).toBeNull();
  });

  it("fails when the caller entered the phone number on file or the instructions", () => {
    const entered = checkCallBack(call, phones, null, ["user-pat", call.verifiedBy]);
    expect(entered).toMatchObject({ status: "fail" });
    expect(entered.detail).toBe(
      "You entered the phone number on file or the payment instructions, so another person has to make the call-back",
    );
    expect(checkCallBack(call, phones, null, [call.verifiedBy]).status).toBe("fail");
  });

  it("fails when nobody is recorded as having entered them: it cannot be shown to be someone else", () => {
    const unknown = checkCallBack(call, phones, null, ["user-pat", null]);
    expect(unknown.status).toBe("fail");
    expect(unknown.detail).toMatch(/Nobody is recorded as having entered/);
  });
});
