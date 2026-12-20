import { createDemoRuntime } from "@clearfile/workflows";
import { describe, expect, it } from "vitest";
import { buildStateModel, changeStateNow } from "./file-state";
import { enterDetailsNow } from "./new-file";

const typed = {
  address: "100 Example Way, Olympia, WA 98501",
  state: "WA",
  buyer: "Bea Example",
  seller: "Sam Example",
  price: "",
  closingDate: "2027-03-12",
};

function waFile() {
  const rt = createDemoRuntime({ env: {} });
  const pat = rt.actAs("processor");
  const made = enterDetailsNow(rt, pat, typed);
  return { rt, pat, id: made.fileId ?? "" };
}

describe("buildStateModel", () => {
  it("shows a typed Washington file as escrow, with the escrow officer at closing", () => {
    const { rt, pat, id } = waFile();
    expect(buildStateModel(rt, id, pat)).toEqual({
      fileId: id,
      state: "WA",
      heading: "WA, Washington",
      practice: "Escrow practice. At closing: escrow officer.",
      notice: null,
      canChange: true,
    });
  });

  it("shows the demo files as the Texas title company model they are", () => {
    const rt = createDemoRuntime({ env: {} });
    expect(buildStateModel(rt, "file-123-maple", rt.actAs("processor"))).toMatchObject({
      state: "TX",
      practice: "Title company practice. At closing: closer, buyer, seller.",
      notice: null,
      canChange: false,
    });
  });

  it("names the attorney model, and no file at all", () => {
    const { rt, pat } = waFile();
    const made = enterDetailsNow(rt, pat, {
      ...typed,
      address: "1 Sample St, Albany, NY",
      state: "NY",
    });
    expect(buildStateModel(rt, made.fileId ?? "", pat)?.practice).toBe(
      "Attorney practice. At closing: attorney, buyer, seller.",
    );
    expect(buildStateModel(rt, "nope", pat)).toBeNull();
  });

  it("carries the plain notice while the state is only assumed", () => {
    const { rt, pat, id } = waFile();
    const file = rt.ctx.store.files.get(rt.ctx.tenantId, id);
    if (file === undefined) throw new Error("file missing");
    rt.ctx.store.files.put(rt.ctx.tenantId, { ...file, state: "TX", stateSource: "assumed" });
    expect(buildStateModel(rt, id, pat)?.notice).toBe(
      "State not found in the address: set to TX. Change it.",
    );
  });

  it("offers no change to a client", () => {
    const { rt, id } = waFile();
    expect(buildStateModel(rt, id, rt.users.client)?.canChange).toBe(false);
  });
});

describe("changeStateNow", () => {
  it("changes the state and says so", () => {
    const { rt, pat, id } = waFile();
    expect(changeStateNow(rt, pat, id, "CA")).toEqual({
      ok: true,
      message: "The state is CA. The checklist will follow it.",
    });
    expect(rt.ctx.store.files.get(rt.ctx.tenantId, id)?.state).toBe("CA");
  });

  it("gives the refusal in plain words", () => {
    const { rt, pat, id } = waFile();
    expect(changeStateNow(rt, pat, id, "Washington")).toEqual({
      ok: false,
      message: "Choose a two-letter state, like WA.",
    });
    expect(changeStateNow(rt, rt.users.client, id, "WA").ok).toBe(false);
  });
});
