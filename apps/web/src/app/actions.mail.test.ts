import { createDemoRuntime, mailRecordFor, openDrafts } from "@clearfile/workflows";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The follow-up actions in a live office that can send: the live workspace is stood in for by the
// demo workspace (the saving step is tested with its own database), and the provider is a fake
// `fetch`, so nothing leaves the machine and no key is real.

const { jar, revalidate, office } = vi.hoisted(() => ({
  jar: new Map<string, string>(),
  revalidate: vi.fn(),
  office: { rt: undefined as unknown },
}));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    set: (name: string, value: string) => void jar.set(name, value),
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name) } : undefined),
  }),
}));
vi.mock("next/cache", () => ({ revalidatePath: revalidate }));
vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Error(`redirect:${path}`);
  },
}));
vi.mock("../lib/live-mode", async (original) => ({
  ...(await original<typeof import("../lib/live-mode")>()),
  isLiveMode: () => true,
}));
vi.mock("../lib/runtime", async (original) => ({
  ...(await original<typeof import("../lib/runtime")>()),
  getWorkspace: async () => office.rt,
}));
vi.mock("../lib/runtime", async (original) => ({
  ...(await original<typeof import("../lib/runtime")>()),
  getWorkspace: async () => office.rt,
}));
vi.mock("../lib/with-workspace", () => ({
  withWorkspace: async (fn: (rt: unknown) => unknown) => fn(office.rt),
}));

import { ACTOR_COOKIE } from "../lib/acting-user";
import { getWorkspace, playMorning } from "../lib/runtime";
import { approveFollowUpAction, sendFollowUpAction } from "./actions";

const form = (values: Record<string, string>): FormData => {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
};

const SETUP = {
  MAIL_PROVIDER: "resend",
  MAIL_API_KEY: "test-key-not-real",
  MAIL_FROM: "Office <orders@example.test>",
};

let calls: Array<{ url: string; auth: string | null; body: Record<string, unknown> }> = [];
function fakeProvider(status: number, body: unknown) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init: RequestInit) => {
      calls.push({
        url,
        auth: new Headers(init.headers).get("authorization"),
        body: JSON.parse(String(init.body)),
      });
      return new Response(JSON.stringify(body), { status });
    }),
  );
}

beforeEach(async () => {
  jar.clear();
  calls = [];
  office.rt = { ...(await playMorning(createDemoRuntime({ env: {} }))), workspace: "live" };
  revalidate.mockClear();
  for (const [name, value] of Object.entries(SETUP)) vi.stubEnv(name, value);
  vi.stubEnv("MAIL_BASE_URL", "http://127.0.0.1:9");
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

async function draftId(): Promise<string> {
  const rt = await getWorkspace();
  return openDrafts(rt.ctx).find((d) => d.status === "draft")?.id ?? "";
}

describe("approving a follow-up where mail is set up", () => {
  it("approves, asks the provider once, and marks it sent only because it accepted", async () => {
    fakeProvider(200, { id: "msg-abc" });
    const id = await draftId();
    jar.set(ACTOR_COOKIE, "closer");
    const result = await approveFollowUpAction(null, form({ draftId: id }));
    expect(result).toMatchObject({ ok: true });
    expect(result?.message).toMatch(/^Approved and sent to /);
    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toBe("http://127.0.0.1:9/emails");
    expect(calls[0]?.auth).toBe("Bearer test-key-not-real");
    const rt = await getWorkspace();
    expect(mailRecordFor(rt.ctx, id)).toMatchObject({ state: "sent", providerId: "msg-abc" });
    expect(revalidate).toHaveBeenCalledWith("/", "layout");
    // A second click cannot send again.
    expect((await sendFollowUpAction(null, form({ draftId: id })))?.ok).toBe(false);
    expect(calls).toHaveLength(1);
  });

  it("a provider failure leaves it approved and unsent, and the Send action can try again", async () => {
    fakeProvider(422, { message: "The `to` field is wrong." });
    const id = await draftId();
    jar.set(ACTOR_COOKIE, "closer");
    const failed = await approveFollowUpAction(null, form({ draftId: id }));
    expect(failed).toMatchObject({ ok: false });
    expect(failed?.message).toContain("Not sent.");
    const rt = await getWorkspace();
    expect(rt.ctx.store.drafts.get(rt.ctx.tenantId, id)?.status).toBe("approved");
    fakeProvider(200, { id: "msg-2" });
    expect(await sendFollowUpAction(null, form({ draftId: id }))).toMatchObject({ ok: true });
    expect(mailRecordFor(rt.ctx, id)?.state).toBe("sent");
  });

  it("test mode refuses an outside recipient without calling the provider", async () => {
    fakeProvider(200, { id: "never" });
    vi.stubEnv("MAIL_ALLOWED_RECIPIENTS", "@only-this.example.test");
    const id = await draftId();
    jar.set(ACTOR_COOKIE, "closer");
    const result = await approveFollowUpAction(null, form({ draftId: id }));
    expect(result?.message).toContain("Test mode: only these addresses can be written to");
    expect(calls).toEqual([]);
  });
});

describe("when mail is not set up, or set up wrongly", () => {
  it("approving only records the decision and says sending is not set up", async () => {
    for (const name of Object.keys(SETUP)) vi.stubEnv(name, undefined);
    const id = await draftId();
    jar.set(ACTOR_COOKIE, "closer");
    const result = await approveFollowUpAction(null, form({ draftId: id }));
    expect(result?.message).toContain(
      "Sending is not set up: approval records your decision only.",
    );
    expect((await sendFollowUpAction(null, form({ draftId: id })))?.message).toContain(
      "Sending is not set up",
    );
    const rt = await getWorkspace();
    expect(rt.ctx.store.drafts.get(rt.ctx.tenantId, id)).toMatchObject({ status: "approved" });
    expect(mailRecordFor(rt.ctx, id)).toBeUndefined();
  });

  it("a wrong setting is said to be wrong, and nothing is sent", async () => {
    fakeProvider(200, { id: "never" });
    vi.stubEnv("MAIL_API_KEY", undefined);
    const id = await draftId();
    jar.set(ACTOR_COOKIE, "closer");
    const result = await approveFollowUpAction(null, form({ draftId: id }));
    expect(result?.message).toContain("set up wrongly");
    expect((await sendFollowUpAction(null, form({ draftId: id })))?.message).toContain(
      "set up wrongly",
    );
    expect(calls).toEqual([]);
  });
});
