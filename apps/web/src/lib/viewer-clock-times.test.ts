import { createDemoRuntime } from "@clearfile/workflows";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { recentPeopleChanges } from "./people/ledger";
import { loadSettlementPage } from "./settlement-page";
import { documentRow } from "./workspace/documents";
import { buildReviewModel } from "./workspace/review-model";

// Dates the screens say about a saved moment (settlement sign-off, a change to people, the day a
// document arrived) must be read on the viewer's clock, not as UTC. Everything here is made up.

const zone = vi.hoisted(() => ({ current: null as string | null }));
vi.mock("./viewer-zone", () => ({ viewerZone: () => zone.current }));

beforeEach(() => vi.stubEnv("WORKSPACE_MODE", "live"));
afterEach(() => {
  vi.unstubAllEnvs();
  zone.current = null;
});

// 03:00 UTC on Dec 19 is Dec 18 in Chicago (UTC-6), 8:30 am Dec 19 in Kolkata, 4 pm Dec 19 in
// Auckland (UTC+13). 20:30 UTC is Dec 19 in Chicago and already Dec 20 in Kolkata and Auckland.
const EARLY = "2026-12-19T03:00:00.000Z";
const LATE = "2026-12-19T20:30:00.000Z";

describe("a document's received day", () => {
  const received = (at: string): string => {
    const rt = createDemoRuntime({ env: {} });
    const doc = rt.ctx.store.documents.list(rt.ctx.tenantId)[0];
    if (doc === undefined) throw new Error("no document");
    rt.ctx.ledger.docMeta[doc.id] = { receivedAt: at, emailId: null };
    return documentRow(rt.ctx, doc).receivedOn;
  };

  it.each([
    ["America/Chicago", EARLY, "2026-12-18"],
    ["Asia/Kolkata", EARLY, "2026-12-19"],
    ["Pacific/Auckland", EARLY, "2026-12-19"],
    ["America/Chicago", LATE, "2026-12-19"],
    ["Asia/Kolkata", LATE, "2026-12-20"],
    ["Pacific/Auckland", LATE, "2026-12-20"],
  ])("on %s, %s is the day %s", (where, at, day) => {
    zone.current = where;
    expect(received(at)).toBe(day);
  });

  it("keeps the demo's days as they were saved", () => {
    vi.stubEnv("WORKSPACE_MODE", "demo");
    zone.current = "Pacific/Auckland";
    expect(received(LATE)).toBe("2026-12-19");
  });
});

describe("the day of a change to people", () => {
  const changeAt = async (at: string): Promise<string | undefined> => {
    const events = [{ id: "1", at, action: "people.added", after: "Added Sam Staff" }];
    const rt = { ctx: { tenantId: "office", audit: { list: () => events } } };
    return (await recentPeopleChanges(rt))[0]?.at;
  };

  it("is read on the viewer's clock", async () => {
    zone.current = "Asia/Kolkata";
    expect(await changeAt(LATE)).toBe("2026-12-20T02:00:00.000Z");
    zone.current = "Pacific/Auckland";
    expect(await changeAt(LATE)).toBe("2026-12-20T09:30:00.000Z");
    zone.current = "America/Chicago";
    expect(await changeAt(EARLY)).toBe("2026-12-18T21:00:00.000Z");
  });
});

describe("the day a person chose a value on the review screen", () => {
  const chosenAt = async (at: string): Promise<string | undefined> => {
    const { playMorning } = await import("./runtime");
    const rt = await playMorning(createDemoRuntime({ env: {} }));
    const reading = rt.ctx.ledger.readings["doc-payoff-maple"];
    const field = Object.values(reading?.fields ?? {})[0];
    if (field === undefined) throw new Error("no field");
    field.resolvedBy = { userId: rt.users.closer.id, at, note: "Checked by phone" };
    return buildReviewModel(rt.ctx, "doc-payoff-maple")?.fields.find((f) => f.resolved)?.resolved
      ?.at;
  };

  it("is read on the viewer's clock", async () => {
    zone.current = "Pacific/Auckland";
    expect(await chosenAt(LATE)).toBe("2026-12-20T09:30:00.000Z");
    zone.current = "America/Chicago";
    expect(await chosenAt(EARLY)).toBe("2026-12-18T21:00:00.000Z");
  });
});

describe("the settlement sign-off time", () => {
  const signedOffAt = (at: string): string | null => {
    const rt = createDemoRuntime({ env: {} });
    const id = "file-310-birch";
    const facts = rt.ctx.ledger.facts[id];
    if (facts === undefined) throw new Error("no facts");
    facts.settlementSignoff = { userId: rt.users.closer.id, at };
    const page = loadSettlementPage(rt, "310-birch-ln");
    if (!page.found || page.refused !== null) throw new Error("no model");
    return page.model.signedOff?.when ?? null;
  };

  it.each([
    ["America/Chicago", "Dec 18, 2026 at 9:00 pm"],
    ["Asia/Kolkata", "Dec 19, 2026 at 8:30 am"],
    ["Pacific/Auckland", "Dec 19, 2026 at 4:00 pm"],
  ])("on %s reads %s", (where, words) => {
    zone.current = where;
    expect(signedOffAt(EARLY)).toBe(words);
  });

  it("is still the saved time in the demo", () => {
    vi.stubEnv("WORKSPACE_MODE", "demo");
    zone.current = "Asia/Kolkata";
    expect(signedOffAt(EARLY)).toBe("Dec 19, 2026 at 3:00 am");
  });
});
