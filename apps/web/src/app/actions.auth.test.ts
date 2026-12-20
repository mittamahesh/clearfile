import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Every server action, with sign-in on. The commands behind them are replaced by stand-ins that
// write down who they were run as, so the test sees exactly which person each action acts as.

const { jar, seen, stand, gate } = vi.hoisted(() => {
  const seen: Array<{
    name: string;
    role: string;
    person?: string | null | undefined;
    user?: string;
  }> = [];
  const stand =
    (name: string) =>
    (_rt: unknown, actor: { role: string; name: string }, ...rest: unknown[]) => {
      const input = rest[0] as { person?: string | null } | undefined;
      seen.push({ name, role: actor.role, user: actor.name, person: input?.person });
      return { ok: false as const, message: `${name} stand-in` };
    };
  const gate = (name: string) => (_rt: unknown, role: string) => {
    seen.push({ name, role });
    return { ok: false as const, message: `${name} stand-in` };
  };
  return { jar: new Map<string, string>(), seen, stand, gate };
});
vi.mock("next/headers", () => ({
  cookies: async () => ({
    set: (name: string, value: string) => void jar.set(name, value),
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name) } : undefined),
  }),
}));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Error(`redirect:${path}`);
  },
}));

vi.mock("../lib/workspace/commands", async (original) => ({
  ...(await original<typeof import("../lib/workspace/commands")>()),
  closeQueueItem: stand("closeQueueItem"),
  markFlagReviewed: stand("markFlagReviewed"),
  readDocumentNow: stand("readDocumentNow"),
  readSampleContract: stand("readSampleContract"),
  resolveFieldValue: stand("resolveFieldValue"),
  runChasingNow: stand("runChasingNow"),
  approveFollowUp: stand("approveFollowUp"),
  simulateInbound: stand("simulateInbound"),
  startFileNow: stand("startFileNow"),
  verifyAudit: stand("verifyAudit"),
}));
vi.mock("../lib/workspace/upload", () => ({ uploadPdf: stand("uploadPdf") }));
vi.mock("../features/money-gate/gate-commands", () => ({
  recordCall: gate("recordCall"),
  verifyInstructions: gate("verifyInstructions"),
  askForRelease: gate("askForRelease"),
  approveAsActor: gate("approveAsActor"),
  authoriseRelease: gate("authoriseRelease"),
}));
vi.mock("../features/money-gate/credit-command", () => ({ addCredit: gate("addCredit") }));
vi.mock("../features/money-gate/signoff-command", () => ({ signOff: gate("signOff") }));

import {
  addCreditAction,
  approveAction,
  authoriseAction,
  recordCallAction,
  requestAction,
  signOffAction,
  switchActorAction,
  verifyAction,
} from "../features/money-gate/actions";
import { ACTOR_COOKIE } from "../lib/acting-user";
import { SESSION_COOKIE, signSession, startSession } from "../lib/auth/session";
import { parseUsers } from "../lib/auth/users";
import { resetRuntime } from "../lib/runtime";
import { passwordEnv, TEST_SECRET, TEST_USERS } from "../lib/test-support/auth-fixtures";
import {
  approveFollowUpAction,
  closeItemAction,
  markReviewedAction,
  readDocumentAction,
  readSampleAction,
  resetDemoAction,
  resolveFieldAction,
  runChasingAction,
  sendFollowUpAction,
  setActAs,
  simulateInboundAction,
  startFileAction,
  uploadPdfAction,
  verifyAuditAction,
} from "./actions";

const form = (values: Record<string, string> = {}): FormData => {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
};
const withFile = form({ fileId: "123-maple-st" });

/** Every server action that runs a command as the acting person. */
const ACTIONS: Array<[string, () => Promise<unknown>]> = [
  ["closeItemAction", () => closeItemAction(null, form())],
  ["markReviewedAction", () => markReviewedAction(null, form())],
  ["resolveFieldAction", () => resolveFieldAction(null, form())],
  ["readDocumentAction", () => readDocumentAction(null, form())],
  ["runChasingAction", () => runChasingAction(null, form())],
  ["approveFollowUpAction", () => approveFollowUpAction(null, form())],
  ["simulateInboundAction", () => simulateInboundAction(null, form())],
  ["uploadPdfAction", () => uploadPdfAction(null, form())],
  ["verifyAuditAction", () => verifyAuditAction()],
  ["readSampleAction", () => readSampleAction()],
  ["startFileAction", () => startFileAction(null, form({ fileId: "f" }))],
  ["recordCallAction", () => recordCallAction(null, withFile)],
  ["verifyAction", () => verifyAction(null, withFile)],
  ["requestAction", () => requestAction(null, withFile)],
  ["approveAction", () => approveAction(null, withFile)],
  ["authoriseAction", () => authoriseAction(null, withFile)],
  ["addCreditAction", () => addCreditAction(null, withFile)],
  ["signOffAction", () => signOffAction(null, withFile)],
];

const users = parseUsers(JSON.stringify(TEST_USERS));
const signInAs = (email: string) => {
  const user = users.find((u) => u.email === email);
  if (user === undefined) throw new Error("fixture");
  jar.set(SESSION_COOKIE, signSession(startSession(user, Date.now()), TEST_SECRET));
};

beforeEach(() => {
  jar.clear();
  seen.length = 0;
  resetRuntime();
  for (const [name, value] of Object.entries(passwordEnv())) vi.stubEnv(name, value);
});
afterEach(() => vi.unstubAllEnvs());

describe("a forged Act as cookie has no effect on any action", () => {
  it.each(ACTIONS)(
    "%s runs as the signed-in processor, whatever the cookie says",
    async (name, run) => {
      signInAs("pat@example.test");
      for (const forged of ["manager", "closer"]) {
        jar.set(ACTOR_COOKIE, forged);
        seen.length = 0;
        await run().catch(() => undefined);
        expect(seen, `${name} with ${forged}`).toHaveLength(1);
        expect(seen[0]?.role).toBe("processor");
      }
    },
  );

  it("shows the signed-in person's own name to the commands", async () => {
    signInAs("pat@example.test");
    jar.set(ACTOR_COOKIE, "manager");
    await closeItemAction(null, form());
    expect(seen[0]?.user).toBe("Pat Example");
  });

  it("follows the role of whoever is signed in", async () => {
    signInAs("max@example.test");
    await verifyAuditAction();
    await verifyAction(null, withFile);
    expect(seen.map((entry) => entry.role)).toEqual(["manager", "manager"]);
  });
});

describe("no action runs without a valid session", () => {
  it.each(ACTIONS)("%s sends a request with no session to /login", async (_name, run) => {
    jar.set(ACTOR_COOKIE, "manager");
    await expect(run()).rejects.toThrow("redirect:/login");
    expect(seen).toEqual([]);
  });

  it.each(ACTIONS)("%s refuses a tampered or wrong-secret cookie", async (_name, run) => {
    const user = users[0];
    if (user === undefined) throw new Error("fixture");
    jar.set(
      SESSION_COOKIE,
      signSession(startSession(user, Date.now()), "another-secret-another-secret-another"),
    );
    await expect(run()).rejects.toThrow("redirect:/login");
    jar.set(SESSION_COOKIE, "eyJyb2xlIjoibWFuYWdlciJ9.AAAA");
    await expect(run()).rejects.toThrow("redirect:/login");
    expect(seen).toEqual([]);
  });

  it.each(ACTIONS)("%s fails when sign-in is not set up", async (_name, run) => {
    vi.stubEnv("SESSION_SECRET", "short");
    jar.set(ACTOR_COOKIE, "manager");
    await expect(run()).rejects.toThrow("Sign-in is not set up.");
    expect(seen).toEqual([]);
  });

  it("refuses to start the demo over without a session", async () => {
    await expect(resetDemoAction()).rejects.toThrow("redirect:/login");
  });
});

describe("sending a follow-up needs a session too", () => {
  it("sends a request with no session, or a forged one, to /login and does nothing", async () => {
    jar.set(ACTOR_COOKIE, "manager");
    await expect(sendFollowUpAction(null, form({ draftId: "d" }))).rejects.toThrow(
      "redirect:/login",
    );
    jar.set(SESSION_COOKIE, "eyJyb2xlIjoibWFuYWdlciJ9.AAAA");
    await expect(sendFollowUpAction(null, form({ draftId: "d" }))).rejects.toThrow(
      "redirect:/login",
    );
    vi.stubEnv("SESSION_SECRET", "short");
    await expect(sendFollowUpAction(null, form({ draftId: "d" }))).rejects.toThrow(
      "Sign-in is not set up.",
    );
  });

  it("with a session but no mail set up, only says so", async () => {
    signInAs("pat@example.test");
    expect(await sendFollowUpAction(null, form({ draftId: "d" }))).toEqual({
      ok: false,
      message: "Sending is not set up: approval records your decision only.",
    });
  });
});

describe("Act as is refused", () => {
  it("in both switchers, so a processor cannot become a manager", async () => {
    signInAs("pat@example.test");
    await expect(setActAs(form({ role: "manager" }))).rejects.toThrow("turned off");
    await expect(switchActorAction(form({ role: "manager" }))).rejects.toThrow("turned off");
    expect(jar.has(ACTOR_COOKIE)).toBe(false);
  });

  it("when nobody is signed in too", async () => {
    await expect(setActAs(form({ role: "manager" }))).rejects.toThrow("turned off");
    expect(jar.has(ACTOR_COOKIE)).toBe(false);
  });
});

describe("starting the demo over while sign-in is on", () => {
  it("is for a manager only", async () => {
    signInAs("pat@example.test");
    expect(await resetDemoAction()).toEqual({
      ok: false,
      message: "Only a manager can start the demo over while sign-in is on.",
    });
    signInAs("max@example.test");
    expect((await resetDemoAction())?.ok).toBe(true);
  });
});

describe("the AI limit knows who is uploading", () => {
  it("passes the signed-in email to the upload", async () => {
    signInAs("cleo@example.test");
    await uploadPdfAction(null, form());
    expect(seen[0]).toMatchObject({ name: "uploadPdf", person: "cleo@example.test" });
  });
});

describe("with sign-in off the Act as cookie still chooses the role", () => {
  it("is unchanged", async () => {
    vi.stubEnv("AUTH_MODE", undefined);
    jar.set(ACTOR_COOKIE, "manager");
    await verifyAuditAction();
    await verifyAction(null, withFile);
    expect(seen.map((entry) => entry.role)).toEqual(["manager", "manager"]);
    await setActAs(form({ role: "processor" }));
    expect(jar.get(ACTOR_COOKIE)).toBe("processor");
  });
});
