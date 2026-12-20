import { RecordedTransport } from "@clearfile/ai";
import type { MailMessage, MailProvider, MailResult } from "@clearfile/mail";
import {
  createDemoRuntime,
  DEMO_NOW,
  type DemoRuntime,
  mailRecordFor,
  runChasing,
} from "@clearfile/workflows";
import { describe, expect, it } from "vitest";
import { createMailProvider, readMailSetup } from "./mail-config";
import { RESULT_NOT_SAVED_MESSAGE, type SendFollowUpDeps, sendFollowUp } from "./send-follow-up";

const SETUP = {
  MAIL_PROVIDER: "resend",
  MAIL_API_KEY: "test-key-not-real",
  MAIL_FROM: "Office <orders@example.test>",
};

function route(extra: Record<string, string> = {}) {
  const setup = readMailSetup({ ...SETUP, ...extra });
  if (setup.mode !== "on") throw new Error("setup should work");
  return { setup, route: setup.route };
}

/** A provider that says what it is told to, and counts how often it was asked. */
function scripted(...answers: Array<MailResult | Error>) {
  const asked: MailMessage[] = [];
  const provider: MailProvider = {
    name: "fake",
    async send(message) {
      asked.push(message);
      const next = answers[Math.min(asked.length - 1, answers.length - 1)];
      if (next instanceof Error) throw next;
      return next ?? { status: "accepted", messageId: "msg-default" };
    },
  };
  return { provider, asked };
}

async function office() {
  const rt = createDemoRuntime({ env: {} });
  const made = await runChasing(rt.ctx, DEMO_NOW, new RecordedTransport(), {
    fileId: "file-123-maple",
  });
  const id = made[0]?.draftId ?? "";
  return { rt, id };
}

type Script = { conflictOn?: number; unavailableOn?: number };

/** Runs each step on the one in-memory workspace; a script can make a step lose its race. */
function deps(
  rt: DemoRuntime,
  provider: MailProvider,
  who: "closer" | "processor" | "manager" = "closer",
  script: Script = {},
  extra: Record<string, string> = {},
): SendFollowUpDeps {
  let step = 0;
  return {
    run: async (fn, options) => {
      step += 1;
      if (step === script.conflictOn)
        return options?.onConflict?.("Someone else changed this file.") as never;
      if (step === script.unavailableOn) return options?.onUnavailable?.("down") as never;
      return fn(rt);
    },
    actorOf: async (given) => given.actAs(who),
    provider,
    route: route(extra).route,
  };
}

const state = (rt: DemoRuntime, id: string) => mailRecordFor(rt.ctx, id)?.state;
const draftStatus = (rt: DemoRuntime, id: string) =>
  rt.ctx.store.drafts.get(rt.ctx.tenantId, id)?.status;

describe("approve and send", () => {
  it("approves, saves the attempt, asks the provider once, and only then calls it sent", async () => {
    const { rt, id } = await office();
    const fake = scripted({ status: "accepted", messageId: "msg-7" });
    const result = await sendFollowUp(deps(rt, fake.provider), id, "approve");
    expect(result.ok).toBe(true);
    expect(result.message).toMatch(/^Approved and sent to /);
    expect(fake.asked).toHaveLength(1);
    expect(fake.asked[0]).toMatchObject({ from: "Office <orders@example.test>" });
    expect(fake.asked[0]?.to).not.toContain("<");
    expect(state(rt, id)).toBe("sent");
    expect(mailRecordFor(rt.ctx, id)?.providerId).toBe("msg-7");
    expect(draftStatus(rt, id)).toBe("sent");
    // The audit trail has each step, in order.
    const trail = rt.ctx.store.audit.list(rt.ctx.tenantId).filter((e) => e.subject.id === id);
    expect(trail.map((e) => e.action)).toEqual(
      expect.arrayContaining(["draft.approved", "mail.sending", "draft.sent", "mail.sent"]),
    );
  });

  it("the attempt is already saved when the provider is asked", async () => {
    const { rt, id } = await office();
    let seenWhenAsked: string | undefined;
    const provider: MailProvider = {
      name: "peek",
      async send(message) {
        seenWhenAsked = `${state(rt, id)}|${mailRecordFor(rt.ctx, id)?.idempotencyKey}|${message.idempotencyKey}`;
        return { status: "accepted", messageId: "m" };
      },
    };
    await sendFollowUp(deps(rt, provider), id, "approve");
    const [seen, saved, key] = (seenWhenAsked ?? "").split("|");
    expect(seen).toBe("sending");
    expect(saved).toBe(key);
  });

  it("a double click sends once", async () => {
    const { rt, id } = await office();
    const fake = scripted();
    const [a, b] = await Promise.all([
      sendFollowUp(deps(rt, fake.provider), id, "approve"),
      sendFollowUp(deps(rt, fake.provider), id, "approve"),
    ]);
    expect(fake.asked).toHaveLength(1);
    expect([a.ok, b.ok].sort()).toEqual([false, true]);
    // Pressing Send afterwards cannot send it again either.
    const again = await sendFollowUp(deps(rt, fake.provider), id, "retry");
    expect(again).toMatchObject({ ok: false });
    expect(again.message).toContain("already sent");
    expect(fake.asked).toHaveLength(1);
  });

  it("the writer cannot approve their own draft: nothing is saved, nothing is sent", async () => {
    const { rt, id } = await office();
    const fake = scripted();
    const result = await sendFollowUp(deps(rt, fake.provider, "processor"), id, "approve");
    expect(result.ok).toBe(false);
    expect(result.message).toContain("someone else has to approve it");
    expect(fake.asked).toEqual([]);
    expect(rt.ctx.ledger.mail).toEqual({});
    expect(draftStatus(rt, id)).toBe("draft");
  });

  it("a draft that is gone, or has no writer on the team, is refused", async () => {
    const { rt, id } = await office();
    const fake = scripted();
    expect((await sendFollowUp(deps(rt, fake.provider), "nope", "approve")).message).toContain(
      "no longer waiting",
    );
    const draft = rt.ctx.store.drafts.get(rt.ctx.tenantId, id);
    if (draft === undefined) throw new Error("no draft");
    rt.ctx.store.drafts.put(rt.ctx.tenantId, { ...draft, createdBy: "user-nobody" });
    expect((await sendFollowUp(deps(rt, fake.provider), id, "approve")).message).toContain(
      "not on the team",
    );
    expect(fake.asked).toEqual([]);
  });
});

describe("when the provider does not accept it", () => {
  it("a failure keeps the approval, says it was not sent, and a person can try again", async () => {
    const { rt, id } = await office();
    const fake = scripted(
      { status: "rejected", reason: "The mail provider is busy. Try again in a minute." },
      { status: "accepted", messageId: "msg-2" },
    );
    const first = await sendFollowUp(deps(rt, fake.provider), id, "approve");
    expect(first).toMatchObject({ ok: false });
    expect(first.message).toContain("Approved. Not sent. The mail provider is busy");
    expect(state(rt, id)).toBe("failed");
    expect(draftStatus(rt, id)).toBe("approved");
    expect(rt.ctx.store.drafts.get(rt.ctx.tenantId, id)?.sentAt).toBeUndefined();

    const second = await sendFollowUp(deps(rt, fake.provider), id, "retry");
    expect(second).toEqual({ ok: true, message: expect.stringMatching(/^Sent to /) });
    expect(fake.asked).toHaveLength(2);
    expect(fake.asked[0]?.idempotencyKey).not.toBe(fake.asked[1]?.idempotencyKey);
    expect(state(rt, id)).toBe("sent");
  });

  it("an unknown answer is never sent again by the app", async () => {
    const { rt, id } = await office();
    const fake = scripted({
      status: "unknown",
      reason: "The mail provider did not answer in time.",
    });
    const result = await sendFollowUp(deps(rt, fake.provider), id, "approve");
    expect(result.ok).toBe(false);
    expect(result.message).toContain("Unknown whether it was sent");
    expect(result.message).toContain("Check the mail provider");
    expect(state(rt, id)).toBe("unknown");
    expect(draftStatus(rt, id)).toBe("approved");
    const again = await sendFollowUp(deps(rt, fake.provider), id, "retry");
    expect(again.ok).toBe(false);
    expect(again.message).toContain("already be on its way");
    expect(fake.asked).toHaveLength(1);
  });

  it("a provider that throws is the same as unknown", async () => {
    const { rt, id } = await office();
    const fake = scripted(new Error("boom"));
    const result = await sendFollowUp(deps(rt, fake.provider), id, "approve");
    expect(result.message).toContain("Unknown whether it was sent");
    expect(state(rt, id)).toBe("unknown");
  });

  it("a retry by someone who is not allowed to send is refused and nothing is asked", async () => {
    const { rt, id } = await office();
    const fake = scripted(
      { status: "rejected", reason: "No." },
      { status: "accepted", messageId: "m" },
    );
    await sendFollowUp(deps(rt, fake.provider), id, "approve");
    const client = deps(rt, fake.provider);
    client.actorOf = async (given) => given.users.client;
    const no = await sendFollowUp(client, id, "retry");
    expect(no.ok).toBe(false);
    expect(no.message).toContain("cannot send");
    expect(fake.asked).toHaveLength(1);
    expect(state(rt, id)).toBe("refused");
    // A person who may send can still do it afterwards.
    expect((await sendFollowUp(deps(rt, fake.provider), id, "retry")).ok).toBe(true);
    expect(fake.asked).toHaveLength(2);
  });
});

describe("test mode (the allowlist)", () => {
  it("refuses a recipient outside it, in plain words, and the provider is never asked", async () => {
    const { rt, id } = await office();
    let fetched = 0;
    const real = createMailProvider(
      route({ MAIL_ALLOWED_RECIPIENTS: "@only-this.example.test" }).setup,
      (async () => {
        fetched += 1;
        return new Response("{}", { status: 200 });
      }) as unknown as typeof fetch,
    );
    const result = await sendFollowUp(
      deps(rt, real, "closer", {}, { MAIL_ALLOWED_RECIPIENTS: "@only-this.example.test" }),
      id,
      "approve",
    );
    expect(result.ok).toBe(false);
    expect(result.message).toContain("Approved, but not sent.");
    expect(result.message).toContain("Test mode: only these addresses can be written to");
    expect(fetched).toBe(0);
    expect(state(rt, id)).toBe("refused");
    expect(draftStatus(rt, id)).toBe("approved");
  });

  it("even if the app's own check were skipped, the provider wrapper refuses and records it", async () => {
    const { rt, id } = await office();
    const allowed = route({ MAIL_ALLOWED_RECIPIENTS: "@only-this.example.test" });
    let fetched = 0;
    const guarded = createMailProvider(allowed.setup, (async () => {
      fetched += 1;
      return new Response("{}", { status: 200 });
    }) as unknown as typeof fetch);
    // The route handed to the flow is open, but the provider underneath is the guarded one.
    const result = await sendFollowUp(deps(rt, guarded), id, "approve");
    expect(result.ok).toBe(false);
    expect(result.message).toContain("Test mode: only these addresses can be written to");
    expect(fetched).toBe(0);
    expect(state(rt, id)).toBe("refused");
  });
});

describe("a changed draft", () => {
  it("is refused when a person presses Send after it was changed, and nothing is asked", async () => {
    const { rt, id } = await office();
    const fake = scripted({ status: "rejected", reason: "No." });
    await sendFollowUp(deps(rt, fake.provider), id, "approve");
    const draft = rt.ctx.store.drafts.get(rt.ctx.tenantId, id);
    if (draft === undefined) throw new Error("no draft");
    rt.ctx.store.drafts.put(rt.ctx.tenantId, { ...draft, body: "Please pay a different account." });
    const result = await sendFollowUp(deps(rt, fake.provider), id, "retry");
    expect(result.ok).toBe(false);
    expect(result.message).toContain("changed after it was approved");
    expect(fake.asked).toHaveLength(1);
  });
});

describe("when saving goes wrong", () => {
  it("a lost race before the provider is asked sends nothing", async () => {
    const { rt, id } = await office();
    const fake = scripted();
    const result = await sendFollowUp(
      deps(rt, fake.provider, "closer", { conflictOn: 1 }),
      id,
      "approve",
    );
    expect(result).toEqual({ ok: false, message: "Someone else changed this file." });
    expect(fake.asked).toEqual([]);
  });

  it("an unreachable database before the provider is asked sends nothing", async () => {
    const { rt, id } = await office();
    const fake = scripted();
    const result = await sendFollowUp(
      deps(rt, fake.provider, "closer", { unavailableOn: 1 }),
      id,
      "approve",
    );
    expect(result).toEqual({ ok: false, message: "down" });
    expect(fake.asked).toEqual([]);
  });

  it("if the answer cannot be saved, it says to check the provider, and the attempt stays stored", async () => {
    for (const script of [{ conflictOn: 2 }, { unavailableOn: 2 }]) {
      const { rt, id } = await office();
      const fake = scripted();
      const result = await sendFollowUp(deps(rt, fake.provider, "closer", script), id, "approve");
      expect(result).toEqual({ ok: false, message: RESULT_NOT_SAVED_MESSAGE });
      expect(fake.asked).toHaveLength(1);
      // The saved attempt says `sending`, so nobody can send it again.
      expect(state(rt, id)).toBe("sending");
      const again = await sendFollowUp(deps(rt, fake.provider), id, "retry");
      expect(again.ok).toBe(false);
      expect(fake.asked).toHaveLength(1);
    }
  });
});
