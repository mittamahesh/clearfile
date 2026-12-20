import { describe, expect, it } from "vitest";
import { runChasing } from "./chasing";
import { CONTACT_KEYS, CONTACT_LABELS, checkContact, enterContact } from "./contacts";
import { startFile } from "./intake";
import { enterFileDetails } from "./new-file";
import { createDemoRuntime } from "./runtime";

const HOA = { key: "hoa", name: "Hana Example", email: "hana@hoa.example.com" };

function typedFile() {
  const rt = createDemoRuntime({ env: {} });
  const pat = rt.actAs("processor");
  const made = enterFileDetails(rt.ctx, pat, {
    address: "9 Example Row",
    state: "TX",
    buyer: "Bea Example",
    seller: "Sam Example",
    price: "",
    closingDate: "2027-03-12",
  });
  if (!made.ok) throw new Error(made.reason);
  return {
    rt,
    pat,
    client: rt.ctx.store.users.list(rt.ctx.tenantId).find((u) => u.role === "client"),
    id: made.value.fileId,
  };
}

describe("checkContact", () => {
  it("cleans a good entry", () => {
    expect(checkContact({ ...HOA, name: "  Hana   Example " })).toEqual({
      ok: true,
      value: { key: "hoa", name: "Hana Example", email: "hana@hoa.example.com" },
    });
  });

  it("explains each problem in words", () => {
    const empty = checkContact({ key: "", name: " ", email: "" });
    expect(empty).toEqual({
      ok: false,
      problems: {
        name: "Enter the contact's name.",
        email: "Enter the contact's email address.",
        key: "Choose who this contact is.",
      },
    });
    for (const email of [
      "hana",
      "a@b",
      "a b@c.com",
      "a@b.com, c@d.com",
      "x@y.z".padEnd(260, "q"),
    ]) {
      expect(checkContact({ ...HOA, email }).ok, email).toBe(false);
    }
    expect(checkContact({ ...HOA, name: "x".repeat(121) }).ok).toBe(false);
    expect(checkContact({ ...HOA, name: "Hana\u0007" }).ok).toBe(false);
  });

  it("knows every kind of contact a follow-up can be written to", () => {
    expect(CONTACT_KEYS).toHaveLength(Object.keys(CONTACT_LABELS).length);
    for (const key of CONTACT_KEYS) expect(checkContact({ ...HOA, key }).ok).toBe(true);
  });
});

describe("enterContact", () => {
  it("saves the contact with who entered it, and audits before and after", () => {
    const { rt, pat, id } = typedFile();
    expect(enterContact(rt.ctx, pat, id, HOA)).toEqual({ ok: true, value: { key: "hoa" } });
    expect(rt.ctx.ledger.contacts[id]?.hoa).toMatchObject({
      name: "Hana Example",
      email: "hana@hoa.example.com",
      enteredBy: pat.id,
    });
    enterContact(rt.ctx, pat, id, { ...HOA, email: "hana2@hoa.example.com" });
    const events = rt.ctx.audit.list(rt.ctx.tenantId).filter((e) => e.action === "contact.entered");
    expect(events[0]).toMatchObject({ before: null });
    expect(events[0]?.after).toBe(
      "HOA manager: Hana Example <hana@hoa.example.com> (entered by Pat Processor)",
    );
    expect(events[1]?.before).toBe("HOA manager: Hana Example <hana@hoa.example.com>");
  });

  it("refuses a client link, an unknown file and bad input, and saves nothing", () => {
    const { rt, pat, client, id } = typedFile();
    if (client === undefined) throw new Error("no client in the seed");
    expect(enterContact(rt.ctx, client, id, HOA)).toMatchObject({ ok: false });
    expect(enterContact(rt.ctx, pat, "file-nope", HOA)).toMatchObject({
      ok: false,
      reason: "File not found",
    });
    expect(enterContact(rt.ctx, pat, id, { ...HOA, email: "nope" })).toMatchObject({
      ok: false,
      problems: { email: expect.any(String) },
    });
    expect(rt.ctx.ledger.contacts[id]).toEqual({});
  });

  it("gives chasing someone to write to: the draft is addressed to the contact, and waits for approval", async () => {
    const { rt, pat, id } = typedFile();
    expect(startFile(rt.ctx, pat, id).ok).toBe(true);
    const asked: string[] = [];
    const none = await runChasing(rt.ctx, "2027-01-01T09:00:00.000Z", rt.transport, {
      fileId: id,
      initialRequests: true,
      onNoContact: (req) => asked.push(req.code),
    });
    expect(none).toEqual([]);
    expect(asked.length).toBeGreaterThan(0);
    enterContact(rt.ctx, pat, id, HOA);
    const made = await runChasing(rt.ctx, "2027-01-01T09:00:00.000Z", rt.transport, {
      fileId: id,
      initialRequests: true,
    });
    expect(made.map((m) => m.to)).toContain("Hana Example <hana@hoa.example.com>");
    const draft = rt.ctx.store.drafts.list(rt.ctx.tenantId).find((d) => d.fileId === id);
    expect(draft?.status).toBe("draft");
  });
});
