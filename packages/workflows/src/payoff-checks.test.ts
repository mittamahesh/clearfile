import { describe, expect, it } from "vitest";
import {
  checkInstructions,
  checkLender,
  checkPayoffAmount,
  type InstructionsInput,
} from "./payoff-checks";

/** Made-up numbers. The routing number passes its check digit; the account number is not real. */
const GOOD_ROUTING = "135792461";
const instructions = (over: Partial<InstructionsInput> = {}): InstructionsInput => ({
  beneficiary: "Harbor Example Servicing",
  bankName: "First Example Bank",
  routing: GOOD_ROUTING,
  account: "000123454417",
  phone: "",
  ...over,
});

describe("checkLender", () => {
  const lender = {
    name: "Harbor Example Servicing",
    phone: "555-010-0188",
    phoneSource: "Lender website",
  };

  it("cleans a good entry", () => {
    expect(checkLender({ ...lender, name: "  Harbor   Example Servicing " })).toEqual({
      ok: true,
      value: lender,
    });
  });

  it("needs a name, a phone with ten digits, and where the phone came from", () => {
    const empty = checkLender({ name: " ", phone: "", phoneSource: "" });
    expect(empty).toEqual({
      ok: false,
      problems: {
        name: "Enter the lender's name.",
        phone: "Enter the lender's phone number.",
        phoneSource: "Enter where you got the number.",
      },
    });
    const short = checkLender({ ...lender, phone: "555-0100" });
    expect(!short.ok && short.problems.phone).toMatch(/10 to 15 digits/);
    const letters = checkLender({ ...lender, phone: "call Harbor" });
    expect(!letters.ok && letters.problems.phone).toMatch(/only have digits/);
    expect(checkLender({ ...lender, phone: "+1 (555) 010-0188" }).ok).toBe(true);
    expect(checkLender({ ...lender, phone: "1".repeat(16) }).ok).toBe(false);
  });

  it("refuses overlong text and control characters", () => {
    const long = checkLender({ ...lender, name: "x".repeat(121), phoneSource: "y".repeat(161) });
    expect(!long.ok && Object.keys(long.problems)).toEqual(["name", "phoneSource"]);
    const control = checkLender({ ...lender, name: "Harbor\u0007" });
    expect(!control.ok && control.problems.name).toMatch(/character we cannot use/);
  });
});

describe("checkPayoffAmount", () => {
  it("turns dollars and cents into whole cents, without floating point", () => {
    expect(checkPayoffAmount("$184,206.07")).toEqual({ ok: true, value: 18_420_607 });
    expect(checkPayoffAmount(" 184206.07 ")).toEqual({ ok: true, value: 18_420_607 });
    expect(checkPayoffAmount("184206")).toEqual({ ok: true, value: 18_420_600 });
    expect(checkPayoffAmount("0.10")).toEqual({ ok: true, value: 10 });
  });

  it("keeps empty as unknown (null), and never turns it into zero", () => {
    expect(checkPayoffAmount("")).toEqual({ ok: true, value: null });
    expect(checkPayoffAmount("   ")).toEqual({ ok: true, value: null });
    const zero = checkPayoffAmount("0.00");
    expect(!zero.ok && zero.problems.amount).toMatch(/cannot be zero/);
  });

  it("refuses odd money, negatives and absurd sizes", () => {
    for (const bad of ["abc", "12.5", "-5.00", "1,23.00", "$", "1e5"]) {
      const result = checkPayoffAmount(bad);
      expect(result.ok, bad).toBe(false);
    }
    const big = checkPayoffAmount("1,000,000,000.00");
    expect(!big.ok && big.problems.amount).toMatch(/too large/);
    expect(checkPayoffAmount("999,999,999.99").ok).toBe(true);
  });
});

describe("checkInstructions", () => {
  it("keeps only the last four digits of the account number", () => {
    const result = checkInstructions(
      instructions({ routing: "1357 92461", account: "0001 2345 4417" }),
    );
    expect(result).toEqual({
      ok: true,
      value: {
        beneficiary: "Harbor Example Servicing",
        bankName: "First Example Bank",
        routing: GOOD_ROUTING,
        accountLastFour: "4417",
        phone: null,
      },
    });
    expect(JSON.stringify(result)).not.toContain("000123454417");
  });

  it("takes an optional bank name and an optional phone shown on the instructions", () => {
    const result = checkInstructions(instructions({ bankName: " ", phone: "555-010-0199" }));
    expect(result.ok && result.value.bankName).toBeNull();
    expect(result.ok && result.value.phone).toBe("555-010-0199");
    const bad = checkInstructions(instructions({ phone: "12" }));
    expect(!bad.ok && bad.problems.phone).toMatch(/10 to 15 digits/);
  });

  it("needs a beneficiary, a routing number and an account number", () => {
    const result = checkInstructions({
      beneficiary: "",
      bankName: "",
      routing: "",
      account: "",
      phone: "",
    });
    expect(result).toEqual({
      ok: false,
      problems: {
        beneficiary: "Enter the beneficiary's name.",
        routing: "Enter the routing number.",
        account: "Enter the account number.",
      },
    });
  });

  it("refuses a routing number that is not digits, not nine long or fails its check digit", () => {
    for (const routing of ["13579246A", "13579246", "1357924612", "123456789"]) {
      const result = checkInstructions(instructions({ routing }));
      expect(result.ok, routing).toBe(false);
    }
    const letters = checkInstructions(instructions({ routing: "13579246A" }));
    expect(!letters.ok && letters.problems.routing).toBe("The routing number is digits only.");
    const checksum = checkInstructions(instructions({ routing: "123456789" }));
    expect(!checksum.ok && checksum.problems.routing).toMatch(/check digit/);
  });

  it("refuses an account number that is not digits or the wrong length, and never repeats it", () => {
    for (const account of ["12-34-56", "123", "1".repeat(18), "acct4417"]) {
      const result = checkInstructions(instructions({ account }));
      expect(result.ok, account).toBe(false);
      expect(JSON.stringify(result)).not.toContain(account);
    }
  });

  it("does not echo a routing number in its problem sentence", () => {
    const result = checkInstructions(instructions({ routing: "123456789" }));
    expect(JSON.stringify(result)).not.toContain("123456789");
  });
});
