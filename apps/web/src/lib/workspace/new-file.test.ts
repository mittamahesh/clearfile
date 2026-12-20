import { createDemoRuntime } from "@clearfile/workflows";
import { describe, expect, it } from "vitest";
import { enterDetailsNow, missingToStart, typedFromForm } from "./new-file";

const typed = {
  address: "27 Willow Court",
  state: "TX",
  buyer: "Priya Natarajan",
  seller: "Tomas Brandvold",
  price: "425000",
  closingDate: "2027-02-12",
};

describe("enterDetailsNow", () => {
  it("opens a file from what was typed and says everything was entered by the person", () => {
    const rt = createDemoRuntime({ env: {} });
    const result = enterDetailsNow(rt, rt.actAs("processor"), typed);
    expect(result).toMatchObject({ ok: true, message: expect.stringContaining("entered by you") });
    const id = result?.fileId ?? "";
    expect(rt.ctx.store.files.get(rt.ctx.tenantId, id)?.address).toBe("27 Willow Court");
    expect(missingToStart(rt, id)).toEqual([]);
  });

  it("returns one plain sentence per wrong box, and saves nothing", () => {
    const rt = createDemoRuntime({ env: {} });
    const before = rt.ctx.store.files.list(rt.ctx.tenantId).length;
    const result = enterDetailsNow(rt, rt.actAs("processor"), {
      ...typed,
      address: "",
      price: "1.5",
    });
    expect(result).toEqual({
      ok: false,
      message: "Check the details marked below.",
      problems: {
        address: "Enter the property address.",
        price: "Enter the price in whole dollars, like 425000.",
      },
    });
    expect(rt.ctx.store.files.list(rt.ctx.tenantId)).toHaveLength(before);
  });

  it("refuses a client link, and a file that is not there", () => {
    const rt = createDemoRuntime({ env: {} });
    expect(enterDetailsNow(rt, rt.users.client, typed)).toEqual({
      ok: false,
      message: "A client cannot start a file",
      problems: {},
    });
    expect(enterDetailsNow(rt, rt.actAs("processor"), typed, "nope")?.ok).toBe(false);
  });

  it("completes a file that was already opened", () => {
    const rt = createDemoRuntime({ env: {} });
    const pat = rt.actAs("processor");
    const first = enterDetailsNow(rt, pat, { ...typed, seller: "", closingDate: "" });
    const id = first.fileId ?? "";
    expect(missingToStart(rt, id)).toEqual(["the seller's name", "the closing date"]);
    const again = enterDetailsNow(rt, pat, typed, id);
    expect(again).toMatchObject({
      ok: true,
      message: "Saved. Everything here was entered by you.",
    });
    expect(missingToStart(rt, id)).toEqual([]);
    expect(missingToStart(rt, "nope")).toEqual([]);
  });
});

describe("typedFromForm", () => {
  it("reads the six boxes by name", () => {
    expect(typedFromForm((key) => `<${key}>`)).toEqual({
      address: "<address>",
      state: "<state>",
      buyer: "<buyer>",
      seller: "<seller>",
      price: "<price>",
      closingDate: "<closingDate>",
    });
  });
});
