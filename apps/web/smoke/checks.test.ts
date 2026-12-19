import { describe, expect, it } from "vitest";
import {
  containsText,
  formatTable,
  isoDate,
  moneyCents,
  normalise,
  redact,
  summarise,
} from "./checks.ts";
import { contractLines, contractText, expectedFields, MARK } from "./synthetic.ts";

describe("tolerant comparisons", () => {
  it("ignores case, punctuation and spacing but not words", () => {
    expect(normalise("  4821 Smoke-Test LANE, ")).toBe("4821 smoke test lane");
    expect(containsText("4821 Smoke Test Lane, Exampleton, TX", "4821 smoke test lane")).toBe(true);
    expect(containsText("14821 Smoke Test Lane", "4821 Smoke Test Lane")).toBe(false);
    expect(containsText("anything", "")).toBe(false);
  });

  it("reads money and dates the way the review screen prints them", () => {
    expect(moneyCents("$412,500.00")).toBe("41250000");
    expect(moneyCents("412500")).toBe("41250000");
    expect(moneyCents("$5,000.5")).toBe("500050");
    expect(moneyCents("Unknown")).toBeNull();
    expect(isoDate("March 3, 2027")).toBe("2027-03-03");
    expect(isoDate("Mar 16, 2027")).toBe("2027-03-16");
    expect(isoDate("2027-04-16")).toBe("2027-04-16");
    expect(isoDate("Smarch 3, 2027")).toBeNull();
    expect(isoDate("Ma 3, 2027")).toBeNull();
    expect(isoDate("Unknown")).toBeNull();
  });
});

describe("what a run prints", () => {
  it("removes secrets and their encoded form", () => {
    expect(redact("a b@x.io p&w=1 /p%26w%3D1", ["p&w=1", "", "b@x.io"])).toBe(
      "a [hidden] [hidden] /[hidden]",
    );
  });

  it("keeps a few lines, without colour codes, cut to length", () => {
    const esc = String.fromCharCode(27);
    expect(summarise(`${esc}[31mfirst${esc}[39m\n\n second \nthird\nfourth`)).toBe(
      "first | second | third",
    );
    expect(summarise("x".repeat(300))).toHaveLength(200);
  });

  it("draws a table with a count", () => {
    const table = formatTable([
      { step: "Health check", pass: true, reason: "live mode, database ok" },
      { step: "Sign in", pass: false, reason: "wrong" },
    ]);
    expect(table).toContain("Health check  PASS    live mode, database ok");
    expect(table).toContain("Sign in       FAIL    wrong");
    expect(table).toContain("1 passed, 1 failed");
  });
});

describe("the made-up contracts", () => {
  it("are marked, and the review values that match them pass while others do not", () => {
    for (const variant of ["pasted", "pdf"] as const) {
      expect(contractLines(variant)[0]).toContain(MARK);
      expect(contractText(variant)).toContain("Closing date:");
      const shown: Record<string, string> = {
        "Property address": "4821 Smoke Test Lane, Exampleton, TX 78999",
        "Buyer name": "SMOKE TEST Buyer One",
        "Seller name": "SMOKE TEST Seller Two",
        "Purchase price": "$412,500.00",
        "Earnest money": "$5,000.00",
        "Contract date": "March 3, 2027",
        "Closing date": "April 16, 2027",
      };
      const wants = expectedFields(variant);
      expect(wants).toHaveLength(7);
      const matching = wants.filter((w) => w.matches(shown[w.label] ?? ""));
      // The pasted deal matches its own values. The PDF deal uses different ones, so none match.
      expect(matching).toHaveLength(variant === "pasted" ? 7 : 0);
    }
  });
});
