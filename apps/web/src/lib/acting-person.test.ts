import {
  createDemoRuntime,
  createLiveRuntime,
  createLiveWorkspace,
  livePersonId,
} from "@clearfile/workflows";
import { describe, expect, it } from "vitest";
import { personFor } from "./acting-person";

describe("personFor", () => {
  it("is the demo's person for the role, because the demo has one person per role", () => {
    const rt = createDemoRuntime({ env: {} });
    expect(personFor(rt, { email: "anyone@example.test", role: "closer" })).toEqual(
      rt.actAs("closer"),
    );
  });

  it("is the signed-in person's own record in a live office, found by email whatever its case", () => {
    const ctx = createLiveWorkspace({
      officeName: "Example Office",
      people: [
        { email: "pat@example.test", name: "Pat Example", role: "processor" },
        { email: "pia@example.test", name: "Pia Example", role: "processor" },
      ],
    });
    const rt = createLiveRuntime(ctx);
    const pia = personFor(rt, { email: "PIA@example.test", role: "processor" });
    expect(pia).toMatchObject({ id: livePersonId("pia@example.test"), name: "Pia Example" });
    // Two people share a role, and each is still themselves in the audit trail.
    expect(personFor(rt, { email: "pat@example.test", role: "processor" }).name).toBe(
      "Pat Example",
    );
  });
});
