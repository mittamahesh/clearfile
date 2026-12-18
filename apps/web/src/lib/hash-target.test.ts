import { describe, expect, it } from "vitest";
import { hashTarget } from "./hash-target";

describe("hashTarget", () => {
  it("reads the id after the #", () => {
    expect(hashTarget("#review")).toBe("review");
    expect(hashTarget("follow-ups")).toBe("follow-ups");
  });

  it("is null for no hash", () => {
    expect(hashTarget("")).toBeNull();
    expect(hashTarget("#")).toBeNull();
  });

  it("decodes percent-encoding, and keeps a broken one as written", () => {
    expect(hashTarget("#a%20b")).toBe("a b");
    expect(hashTarget("#100%")).toBe("100%");
  });
});
