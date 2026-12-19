import { livePersonId } from "@clearfile/workflows";
import { describe, expect, it } from "vitest";
import { activePersonIds } from "./active";

const admin = { mode: "password", secret: "x", users: [{ email: "Pat@Example.test" }] } as never;
const saved = async () => [{ email: "new@example.test" }];

describe("activePersonIds", () => {
  it("is the administrator's people and the people added in the app, and nobody removed", async () => {
    const ids = await activePersonIds(saved, true, admin);
    expect(ids).toEqual(
      new Set([livePersonId("pat@example.test"), livePersonId("new@example.test")]),
    );
    expect(ids?.has(livePersonId("gone@example.test"))).toBe(false);
  });

  it("is null in the demo and with no password list, where everyone counts", async () => {
    expect(await activePersonIds(saved, false, admin)).toBeNull();
    expect(await activePersonIds(saved, true, { mode: "off" })).toBeNull();
  });
});
