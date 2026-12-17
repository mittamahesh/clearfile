import { describe, expect, expectTypeOf, it } from "vitest";
import {
  buildDraftRequest,
  type DraftContext,
  type DraftMessage,
  draftMessage,
} from "./draft-message";
import type { ModelTransport } from "./types";

const context: DraftContext = {
  fileId: "file-48-oak",
  purpose: "chase-document",
  tenantName: "Maple Title",
  senderName: "Casey Closer",
  recipient: { name: "Oak Ridge HOA", email: "manager@oakridge-hoa.example.com" },
  facts: ["Closing is on 2026-12-23", "The statement of account is still missing"],
  ask: "Please send the statement of account for 48 Oak Ave.",
};

const say = (text: string): ModelTransport => ({
  complete: async () => ({ text, usage: { inputTokens: 1, outputTokens: 1 } }),
});

describe("draftMessage", () => {
  it("always returns a draft that needs approval", async () => {
    const draft = await draftMessage(
      context,
      say(
        JSON.stringify({
          subject: "Statement request",
          body: "Hello, could you send the statement before 2026-12-23?",
        }),
      ),
    );
    expect(draft).toMatchObject({
      status: "draft",
      needsApproval: true,
      source: "model",
      fileId: "file-48-oak",
    });
    expect(draft.to.email).toBe("manager@oakridge-hoa.example.com");
    expectTypeOf<DraftMessage["status"]>().toEqualTypeOf<"draft">();
    expectTypeOf<DraftMessage["needsApproval"]>().toEqualTypeOf<true>();
  });

  it("falls back to a template when the model output is malformed or the call fails", async () => {
    const down: ModelTransport = {
      complete: async () => {
        throw new Error("down");
      },
    };
    for (const transport of [say("not json"), say('{"subject": ""}'), down]) {
      const draft = await draftMessage(context, transport);
      expect(draft).toMatchObject({ status: "draft", source: "template" });
      expect(draft.body).toContain(context.ask);
      expect(draft.body).toContain("- Closing is on 2026-12-23");
    }
  });

  it("rejects a draft that invents an amount or an account number", async () => {
    const invented = say(
      JSON.stringify({ subject: "Payment", body: "Please wire $1,234.00 to account 99887766." }),
    );
    expect((await draftMessage(context, invented)).source).toBe("template");
  });

  it("builds a template with no facts", async () => {
    const draft = await draftMessage({ ...context, facts: [] }, say("x"));
    expect(draft.body).not.toContain("- ");
  });

  it("asks the model to avoid bank details", () => {
    const request = buildDraftRequest(context, "hard");
    expect(request.system).toContain("Never include bank account");
    expect(request.tier).toBe("hard");
  });
});
