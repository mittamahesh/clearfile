import { describe, expect, it } from "vitest";
import { recentPeopleChanges } from "./ledger";

type Event = { id: string; at: string; action: string; after: string | null };
const rt = (events: Event[]) => ({
  ctx: { tenantId: "office", audit: { list: () => events } },
});
const event = (id: string, action: string, after: string | null): Event => ({
  id,
  at: `2026-12-19T09:0${id}:00.000Z`,
  action,
  after,
});

describe("recentPeopleChanges", () => {
  it("lists only changes to people, newest first, up to the limit", async () => {
    const events = [
      event("1", "people.added", "first"),
      event("2", "auth.signed-in", "signed in"),
      event("3", "people.removed", "second"),
      event("4", "people.role-changed", "third"),
    ];
    expect((await recentPeopleChanges(rt(events))).map((c) => c.text)).toEqual([
      "third",
      "second",
      "first",
    ]);
    expect(await recentPeopleChanges(rt(events), 1)).toEqual([
      { id: "4", at: "2026-12-19T09:04:00.000Z", text: "third" },
    ]);
  });

  it("is empty when nothing has changed, and shows an empty line for an entry with no text", async () => {
    expect(await recentPeopleChanges(rt([event("1", "auth.signed-in", "x")]))).toEqual([]);
    expect((await recentPeopleChanges(rt([event("1", "people.added", null)])))[0]?.text).toBe("");
  });
});
