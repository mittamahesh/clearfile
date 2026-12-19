import { RecordedTransport } from "@clearfile/ai";
import { describe, expect, it } from "vitest";
import { createLiveWorkspace, type LivePerson, livePersonId } from "./live";
import { createLiveRuntime } from "./live-runtime";

const PEOPLE: LivePerson[] = [
  { email: "pat@office.example.test", name: "Pat Example", role: "processor" },
  { email: "max@office.example.test", name: "Max Example", role: "manager" },
];
const ctx = () => createLiveWorkspace({ officeName: "Example Office", people: PEOPLE });

describe("createLiveRuntime", () => {
  it("is a live workspace whose people are the saved people", () => {
    const rt = createLiveRuntime(ctx());
    expect(rt.workspace).toBe("live");
    expect(rt.actAs("processor").id).toBe(livePersonId("pat@office.example.test"));
    expect(rt.actAs("manager").name).toBe("Max Example");
    expect(rt.users.processor).toEqual(rt.actAs("processor"));
    expect(rt.outbox.sent).toEqual([]);
  });

  it("stands in a placeholder for a role nobody has, which is not in the saved people", () => {
    const c = ctx();
    const rt = createLiveRuntime(c);
    expect(rt.actAs("closer")).toMatchObject({ id: "user-vacant-closer", role: "closer" });
    expect(rt.users.client.role).toBe("client");
    expect(c.store.users.get(c.tenantId, "user-vacant-closer")).toBeUndefined();
  });

  it("reads nothing with a model when no key is set", () => {
    const rt = createLiveRuntime(ctx(), { env: {} });
    expect(rt.mode).toBe("recorded");
    expect(rt.transport).toBeInstanceOf(RecordedTransport);
  });

  it("uses the live model whenever a key is set for the chosen provider", () => {
    const gateway = createLiveRuntime(ctx(), { env: { MODELGATE_API_KEY: "test-only" } });
    expect(gateway.mode).toBe("live");
    expect(gateway.transport).not.toBeInstanceOf(RecordedTransport);
    const gemini = createLiveRuntime(ctx(), {
      env: { AI_PROVIDER: "gemini", GEMINI_API_KEY: "test-only" },
    });
    expect(gemini.mode).toBe("live");
    // A gateway key does not switch Gemini on.
    expect(
      createLiveRuntime(ctx(), { env: { AI_PROVIDER: "gemini", MODELGATE_API_KEY: "x" } }).mode,
    ).toBe("recorded");
  });
});
