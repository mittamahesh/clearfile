import { describe, expect, it } from "vitest";
import { withRecipientPolicy } from "./guard";
import { ANYONE, parseAllowlist, type RecipientPolicy } from "./recipient";
import type { MailMessage, MailProvider } from "./types";

function allowlist(raw: string): RecipientPolicy {
  const policy = parseAllowlist(raw);
  if (policy === null) throw new Error("the test's allowlist is not valid");
  return policy;
}

const message = (to: string): MailMessage => ({
  from: "Office <orders@example.test>",
  to,
  subject: "s",
  text: "t",
  idempotencyKey: "k",
});

function recorder(): MailProvider & { seen: MailMessage[] } {
  const seen: MailMessage[] = [];
  return {
    name: "fake",
    seen,
    async send(m) {
      seen.push(m);
      return { status: "accepted", messageId: "id-1" };
    },
  };
}

describe("withRecipientPolicy", () => {
  it("passes on only the one bare address, with the provider's name", async () => {
    const inner = recorder();
    const guarded = withRecipientPolicy(inner, ANYONE);
    expect(guarded.name).toBe("fake");
    expect(await guarded.send(message("Ari <ari@example.test>"))).toEqual({
      status: "accepted",
      messageId: "id-1",
    });
    expect(inner.seen.map((m) => m.to)).toEqual(["ari@example.test"]);
  });

  it("refuses an address outside the allowlist and never reaches the provider", async () => {
    const inner = recorder();
    const guarded = withRecipientPolicy(inner, allowlist("@example.test"));
    const result = await guarded.send(message("someone@elsewhere.test"));
    expect(result).toMatchObject({ status: "refused" });
    expect(result.status === "refused" && result.reason).toContain("Test mode");
    expect(inner.seen).toEqual([]);
  });

  it("refuses a policy that vouches for something that is not an address", async () => {
    const inner = recorder();
    const odd = {
      restricted: false,
      entries: [],
      check: () => ({ ok: true as const, address: "x" }),
    };
    const result = await withRecipientPolicy(inner, odd).send(message("a@example.test"));
    expect(result).toMatchObject({ status: "refused" });
    expect(inner.seen).toEqual([]);
  });
});
