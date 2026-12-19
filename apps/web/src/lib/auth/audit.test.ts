import { verifyChain } from "@clearfile/core";
import { describe, expect, it } from "vitest";
import { getWorkspace, resetRuntime } from "../runtime";
import {
  FAILURE_RECORDS_PER_WINDOW,
  recordFailedSignIn,
  recordSignedIn,
  recordSignedOut,
} from "./audit";
import { startSession } from "./session";
import { emailFingerprint } from "./throttle";

const NOW = Date.UTC(2026, 11, 19, 9, 0, 0);
const user = {
  email: "pat@example.test",
  name: "Pat Example",
  role: "processor" as const,
  hash: "h",
};
const session = {
  email: user.email,
  name: user.name,
  role: user.role,
  payload: startSession(user, NOW),
};

const events = async (action: string) => {
  const rt = await getWorkspace();
  return rt.ctx.audit.list(rt.ctx.tenantId).filter((event) => event.action === action);
};

describe("the sign-in audit trail", () => {
  it("records a sign-in and a sign-out against the role's person, and the chain still verifies", async () => {
    resetRuntime();
    await recordSignedIn(session);
    await recordSignedOut(session);
    const rt = await getWorkspace();
    const [signedIn] = await events("auth.signed-in");
    const [signedOut] = await events("auth.signed-out");
    expect(signedIn?.after).toBe("signed in: pat@example.test");
    expect(signedOut?.after).toBe("signed out: pat@example.test");
    expect(signedIn?.actorId).toBe(rt.actAs("processor").id);
    expect(verifyChain(rt.ctx.audit.list(rt.ctx.tenantId))).toEqual({ ok: true });
  });

  it("records a failed sign-in with a short fingerprint of the email and nothing else", async () => {
    resetRuntime();
    const fingerprint = emailFingerprint("stranger@example.test");
    await recordFailedSignIn(fingerprint, "wrong", NOW);
    await recordFailedSignIn(fingerprint, "throttled", NOW);
    const failed = await events("auth.sign-in-failed");
    expect(failed.map((event) => event.after)).toEqual([
      `sign-in failed: email ${fingerprint.slice(0, 16)}`,
      `sign-in blocked: email ${fingerprint.slice(0, 16)}`,
    ]);
    expect(JSON.stringify(failed)).not.toContain("stranger");
  });

  it("caps the failures it writes, so a flood cannot grow the chain without bound", async () => {
    resetRuntime();
    const before = (await events("auth.sign-in-failed")).length;
    for (let i = 0; i < FAILURE_RECORDS_PER_WINDOW + 20; i += 1) {
      await recordFailedSignIn(
        emailFingerprint(`x${i}@example.test`),
        "wrong",
        NOW + 20 * 60_000 * 50,
      );
    }
    const after = (await events("auth.sign-in-failed")).length;
    expect(after - before).toBe(FAILURE_RECORDS_PER_WINDOW);
  });
});
