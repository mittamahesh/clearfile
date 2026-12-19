import { createDemoRuntime, enterContact } from "@clearfile/workflows";
import { describe, expect, it } from "vitest";
import { CONTACT_CHOICES, contactRows, saveContact } from "./contact-commands";

describe("contacts of a file", () => {
  it("lists what the order came with, then what a person typed, with who and when", () => {
    const rt = createDemoRuntime({ env: {} });
    const pat = rt.actAs("processor");
    const before = contactRows(rt.ctx, "file-123-maple");
    expect(before.find((r) => r.key === "hoa")?.entry).toBe("Came with the order.");
    enterContact(rt.ctx, pat, "file-123-maple", {
      key: "agent",
      name: "Ava Example",
      email: "ava@realty.example.com",
    });
    const agent = contactRows(rt.ctx, "file-123-maple").find((r) => r.key === "agent");
    expect(agent).toMatchObject({ label: "Real estate agent", name: "Ava Example" });
    expect(agent?.entry).toMatch(/^Entered by Pat Processor on \w{3} \d+, \d{4}\.$/);
    expect(contactRows(rt.ctx, "file-nope")).toEqual([]);
    expect(CONTACT_CHOICES.map((c) => c.key)).toContain("hoa");
  });

  it("answers in words only", () => {
    const rt = createDemoRuntime({ env: {} });
    const pat = rt.actAs("processor");
    expect(saveContact(rt, pat, "file-123-maple", { key: "hoa", name: "H", email: "bad" })).toEqual(
      {
        ok: false,
        message: "Check the details marked below.",
        problems: { email: "Enter one email address, like name@example.com." },
      },
    );
    expect(
      saveContact(rt, pat, "file-123-maple", { key: "hoa", name: "H", email: "h@x.example" }),
    ).toMatchObject({ ok: true });
  });
});
