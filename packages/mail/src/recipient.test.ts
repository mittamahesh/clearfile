import { describe, expect, it } from "vitest";
import {
  ANYONE,
  parseAddress,
  parseAllowlist,
  parseRecipient,
  type RecipientPolicy,
} from "./recipient";

function allowlist(raw: string): RecipientPolicy {
  const policy = parseAllowlist(raw);
  if (policy === null) throw new Error("the test's allowlist is not valid");
  return policy;
}

describe("parseAddress", () => {
  it("reads one plain address and lower-cases it", () => {
    expect(parseAddress(" Ari.Agent+x@Agent.Example.Test ")).toEqual({
      address: "ari.agent+x@agent.example.test",
      domain: "agent.example.test",
    });
  });

  it.each([
    "",
    "no-at-sign",
    "@example.test",
    "a@",
    "a b@example.test",
    "a@exa mple.test",
    "a@@example.test",
    "a@example",
    "a@-example.test",
    "a..b@example.test",
    ".a@example.test",
    "a,b@example.test",
    "a@example.test,b@example.test",
    "a;b@example.test",
    '"a b"@example.test',
    `${"x".repeat(65)}@example.test`,
    `a@${"x".repeat(250)}.test`,
  ])("refuses %j", (raw) => {
    expect(parseAddress(raw)).toBeNull();
  });
});

describe("parseRecipient", () => {
  it("takes a bare address or the address inside angle brackets", () => {
    expect(parseRecipient("a@example.test")?.address).toBe("a@example.test");
    expect(parseRecipient("Ari Agent <A@Example.Test>")?.address).toBe("a@example.test");
    expect(parseRecipient("Smith, Jo <jo@example.test>")?.address).toBe("jo@example.test");
  });

  it.each([
    "Ari <a@example.test>, Bo <b@example.test>",
    "Ari <a@example.test> extra",
    "Ari <a@example.test><b@example.test>",
    "Ari <<a@example.test>",
    "Ari > <a@example.test>",
    "Ari <a@example.test\n>",
    "Ari\r\nBcc: x@example.test <a@example.test>",
    "<>",
    "Ari <not an address>",
    "a@example.test\u0000",
  ])("refuses %j", (raw) => {
    expect(parseRecipient(raw)).toBeNull();
  });
});

describe("ANYONE", () => {
  it("lets any one valid address through and nothing else", () => {
    expect(ANYONE.restricted).toBe(false);
    expect(ANYONE.check("Ari <a@example.test>")).toEqual({ ok: true, address: "a@example.test" });
    expect(ANYONE.check("nobody")).toMatchObject({ ok: false });
  });
});

describe("parseAllowlist", () => {
  const policy = allowlist("Ari@Agent.Example.Test, @office.example.test,,");

  it("lists what is allowed and allows exactly that", () => {
    expect(policy.restricted).toBe(true);
    expect(policy.entries).toEqual(["ari@agent.example.test", "@office.example.test"]);
    expect(policy.check("Ari Agent <ari@agent.example.test>")).toEqual({
      ok: true,
      address: "ari@agent.example.test",
    });
    expect(policy.check("anyone@office.example.test")).toMatchObject({ ok: true });
    expect(policy.check("ANYONE@OFFICE.EXAMPLE.TEST")).toMatchObject({ ok: true });
  });

  it("refuses everyone else with the test-mode sentence, naming what is allowed", () => {
    for (const other of [
      "bo@agent.example.test",
      "ari@agent.example.test.evil.test",
      "x@sub.office.example.test",
      "x@evil.test",
    ]) {
      const checked = policy.check(other);
      expect(checked.ok).toBe(false);
      if (!checked.ok) {
        expect(checked.reason).toContain("Test mode: only these addresses can be written to");
        expect(checked.reason).toContain("ari@agent.example.test");
      }
    }
  });

  it("cannot be talked round by a display name or a second recipient", () => {
    expect(policy.check("Ari <ari@agent.example.test>, Bo <bo@evil.test>")).toMatchObject({
      ok: false,
    });
    expect(policy.check("ari@agent.example.test <bo@evil.test>")).toMatchObject({ ok: false });
    expect(policy.check("ari@agent.example.test@evil.test")).toMatchObject({ ok: false });
    expect(policy.check("not an address")).toMatchObject({ ok: false });
  });

  it.each([
    "",
    " , ",
    "*",
    "*@example.test",
    "example.test",
    "@",
    "@example",
    "@*.example.test",
    "ari@agent.example.test; bo@agent.example.test",
    "ari@agent.example.test bo@agent.example.test",
  ])("is invalid, and so shuts the door, for %j", (raw) => {
    expect(parseAllowlist(raw)).toBeNull();
  });
});
