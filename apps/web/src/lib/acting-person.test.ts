import {
  createDemoRuntime,
  createLiveRuntime,
  createLiveWorkspace,
  livePersonId,
} from "@clearfile/workflows";
import { describe, expect, it } from "vitest";
import { actingAs, personFor } from "./acting-person";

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

describe("actingAs", () => {
  const ctx = createLiveWorkspace({
    officeName: "Example Office",
    people: [
      { email: "cleo@example.test", name: "Cleo Example", role: "closer" },
      { email: "cass@example.test", name: "Cass Example", role: "closer" },
      { email: "max@example.test", name: "Max Example", role: "manager" },
    ],
  });
  const rt = createLiveRuntime(ctx);

  it("hands back the person who is acting for their own role, not the first with that role", () => {
    const cass = personFor(rt, { email: "cass@example.test", role: "closer" });
    expect(rt.actAs("closer").name).toBe("Cleo Example");
    const acting = actingAs(rt, cass);
    expect(acting.actAs("closer")).toBe(cass);
  });

  it("leaves every other role, and everything else about the workspace, as it was", () => {
    const cass = personFor(rt, { email: "cass@example.test", role: "closer" });
    const acting = actingAs(rt, cass);
    expect(acting.actAs("manager")).toEqual(rt.actAs("manager"));
    expect(acting.ctx).toBe(rt.ctx);
    expect(acting.outbox).toBe(rt.outbox);
  });
});

describe("personFor, a person added in the app whose record is not saved yet", () => {
  it("is themselves by email in a live office, never the first person with their role", () => {
    const rt = createLiveRuntime(
      createLiveWorkspace({
        officeName: "Example Office",
        people: [{ email: "cleo@example.test", name: "Cleo Example", role: "closer" }],
      }),
    );
    const person = personFor(rt, {
      email: "New.Closer@example.test",
      name: "New Closer",
      role: "closer",
    });
    expect(person).toEqual({
      id: livePersonId("new.closer@example.test"),
      tenantId: "office",
      name: "New Closer",
      role: "closer",
    });
    expect(personFor(rt, { email: "unnamed@example.test", role: "closer" }).name).toBe(
      "unnamed@example.test",
    );
  });
});
