import { UNKNOWN_CLOSING_DATE, verifyChain } from "@clearfile/core";
import { describe, expect, it } from "vitest";
import { startFile } from "./intake";
import {
  checkTypedDetails,
  detailsOfFile,
  enterFileDetails,
  hasClosingDate,
  NEW_FILE_TITLE,
  openFileFromAddress,
  openNewFile,
  type TypedDetails,
} from "./new-file";
import { createDemoRuntime } from "./runtime";
import { exportWorkspace, importWorkspace } from "./snapshot";

const typed = (over: Partial<TypedDetails> = {}): TypedDetails => ({
  address: "27 Willow Court",
  state: "TX",
  buyer: "Priya Natarajan",
  seller: "Tomas Brandvold",
  price: "$425,000",
  closingDate: "2027-02-12",
  ...over,
});

describe("checkTypedDetails", () => {
  it("cleans a good entry: spaces folded, price in cents, empty parts unknown", () => {
    const checked = checkTypedDetails(
      typed({ address: "  27   Willow  Court ", buyer: "", price: "425,000" }),
    );
    expect(checked).toEqual({
      ok: true,
      value: {
        address: "27 Willow Court",
        state: "TX",
        buyer: null,
        seller: "Tomas Brandvold",
        priceCents: 42_500_000,
        closingDate: "2027-02-12",
      },
    });
  });

  it("needs an address and says so in plain words", () => {
    expect(checkTypedDetails(typed({ address: "   " }))).toEqual({
      ok: false,
      problems: { address: "Enter the property address." },
    });
  });

  it("takes whole dollars only, never zero, never an absurd size", () => {
    const problem = (price: string) => {
      const checked = checkTypedDetails(typed({ price }));
      return checked.ok ? null : checked.problems.price;
    };
    expect(problem("425000.50")).toBe("Enter the price in whole dollars, like 425000.");
    expect(problem("four hundred")).toBe("Enter the price in whole dollars, like 425000.");
    expect(problem("1,23,456")).toBe("Enter the price in whole dollars, like 425000.");
    expect(problem("0")).toMatch(/cannot be zero/);
    expect(problem("12345678901")).toMatch(/too large/);
    expect(problem("")).toBeNull();
  });

  it("refuses a date that is not real, and overlong or control-character names", () => {
    const checked = checkTypedDetails(
      typed({ closingDate: "2027-02-30", buyer: "x".repeat(121), seller: "a\u0000b" }),
    );
    expect(checked.ok).toBe(false);
    if (!checked.ok) {
      expect(checked.problems.closingDate).toBe("Enter a real date, like 2027-01-15.");
      expect(checked.problems.buyer).toMatch(/too long/);
      expect(checked.problems.seller).toMatch(/character we cannot use/);
    }
  });
});

describe("enterFileDetails", () => {
  it("opens a file at intake with the typed values, marked as entered by the person", () => {
    const rt = createDemoRuntime({ env: {} });
    const pat = rt.actAs("processor");
    const made = enterFileDetails(rt.ctx, pat, typed());
    expect(made.ok).toBe(true);
    if (!made.ok) return;
    const file = rt.ctx.store.files.get(rt.ctx.tenantId, made.value.fileId);
    expect(file).toMatchObject({
      address: "27 Willow Court",
      stage: "intake",
      closingDate: "2027-02-12",
      parties: [
        { role: "buyer", name: "Priya Natarajan" },
        { role: "seller", name: "Tomas Brandvold" },
      ],
    });
    expect(rt.ctx.ledger.facts[made.value.fileId]?.purchasePriceCents).toBe(42_500_000);
    const events = rt.ctx.audit.list(rt.ctx.tenantId);
    const entered = events.find((e) => e.action === "file.details-entered");
    expect(entered?.actorId).toBe(pat.id);
    expect(entered?.after).toContain("price $425,000.00");
    expect(entered?.after).toContain(`entered by ${pat.name}`);
    expect(verifyChain(events).ok).toBe(true);
  });

  it("keeps an unknown price and closing date unknown, never zero or today", () => {
    const rt = createDemoRuntime({ env: {} });
    const made = enterFileDetails(
      rt.ctx,
      rt.actAs("closer"),
      typed({ price: "", closingDate: "" }),
    );
    if (!made.ok) throw new Error(made.reason);
    const file = rt.ctx.store.files.get(rt.ctx.tenantId, made.value.fileId);
    expect(file?.closingDate).toBe(UNKNOWN_CLOSING_DATE);
    expect(file && hasClosingDate(file)).toBe(false);
    expect(rt.ctx.ledger.facts[made.value.fileId]?.purchasePriceCents).toBeNull();
    expect(detailsOfFile(rt.ctx, made.value.fileId)).toMatchObject({ price: "", closingDate: "" });
  });

  it("refuses bad input and a client link, and writes nothing", () => {
    const rt = createDemoRuntime({ env: {} });
    const before = rt.ctx.audit.list(rt.ctx.tenantId).length;
    expect(enterFileDetails(rt.ctx, rt.actAs("processor"), typed({ address: "" }))).toEqual({
      ok: false,
      reason: "Enter the property address.",
    });
    expect(enterFileDetails(rt.ctx, rt.users.client, typed()).ok).toBe(false);
    expect(rt.ctx.audit.list(rt.ctx.tenantId)).toHaveLength(before);
  });

  it("completes a typed file that is still at intake, then lets it start", () => {
    const rt = createDemoRuntime({ env: {} });
    const pat = rt.actAs("processor");
    const made = enterFileDetails(rt.ctx, pat, typed({ seller: "", closingDate: "" }));
    if (!made.ok) throw new Error(made.reason);
    const id = made.value.fileId;
    expect(startFile(rt.ctx, pat, id)).toEqual({
      ok: false,
      reason: "Add the closing date first.",
    });
    const dated = enterFileDetails(
      rt.ctx,
      pat,
      typed({ seller: "", closingDate: "2027-02-12" }),
      id,
    );
    expect(dated.ok).toBe(true);
    expect(startFile(rt.ctx, pat, id)).toEqual({ ok: false, reason: "Add the seller name first" });
    expect(enterFileDetails(rt.ctx, pat, typed(), id).ok).toBe(true);
    const started = startFile(rt.ctx, pat, id);
    expect(started.ok).toBe(true);
    expect(rt.ctx.store.files.get(rt.ctx.tenantId, id)?.stage).toBe("requirements");
    // Once started, the typed form no longer changes it.
    expect(enterFileDetails(rt.ctx, pat, typed({ address: "1 Other St" }), id)).toEqual({
      ok: false,
      reason: "The file has started, so its details are fixed here",
    });
  });

  it("keeps the lender and any other party it did not edit, with the phone kept for call-backs", () => {
    const rt = createDemoRuntime({ env: {} });
    const pat = rt.actAs("processor");
    const made = enterFileDetails(rt.ctx, pat, typed({ seller: "" }));
    if (!made.ok) throw new Error(made.reason);
    const id = made.value.fileId;
    const file = rt.ctx.store.files.get(rt.ctx.tenantId, id);
    if (file === undefined) throw new Error("no file");
    const lender = { role: "payoffLender" as const, name: "Harbor Example", phone: "555-010-0188" };
    const agent = { role: "agent" as const, name: "Ava Example" };
    rt.ctx.store.files.put(rt.ctx.tenantId, { ...file, parties: [...file.parties, lender, agent] });
    const again = enterFileDetails(
      rt.ctx,
      pat,
      typed({ buyer: "Priya N. Natarajan", seller: "Tomas Brandvold" }),
      id,
    );
    expect(again.ok).toBe(true);
    const parties = rt.ctx.store.files.get(rt.ctx.tenantId, id)?.parties ?? [];
    expect(parties).toEqual([
      { role: "buyer", name: "Priya N. Natarajan" },
      { role: "seller", name: "Tomas Brandvold" },
      lender,
      agent,
    ]);
    // Clearing the buyer removes the buyer, and only the buyer.
    enterFileDetails(rt.ctx, pat, typed({ buyer: "", seller: "Tomas Brandvold" }), id);
    expect((rt.ctx.store.files.get(rt.ctx.tenantId, id)?.parties ?? []).map((p) => p.role)).toEqual(
      ["seller", "payoffLender", "agent"],
    );
  });

  it("refuses to start while the closing date is unknown, builds nothing, then starts once it is set", () => {
    const rt = createDemoRuntime({ env: {} });
    const pat = rt.actAs("processor");
    const made = enterFileDetails(rt.ctx, pat, typed({ closingDate: "" }));
    if (!made.ok) throw new Error(made.reason);
    const id = made.value.fileId;
    const mine = () =>
      rt.ctx.store.requirements.list(rt.ctx.tenantId).filter((r) => r.fileId === id);
    const built = () =>
      rt.ctx.audit.list(rt.ctx.tenantId).filter((e) => e.action === "checklist.built").length;
    const builtBefore = built();
    expect(startFile(rt.ctx, pat, id)).toEqual({
      ok: false,
      reason: "Add the closing date first.",
    });
    expect(mine()).toEqual([]);
    expect(built()).toBe(builtBefore);
    expect(rt.ctx.store.files.get(rt.ctx.tenantId, id)?.stage).toBe("intake");
    expect(enterFileDetails(rt.ctx, pat, typed({ closingDate: "2027-02-12" }), id).ok).toBe(true);
    const started = startFile(rt.ctx, pat, id);
    expect(started.ok).toBe(true);
    expect(mine().length).toBeGreaterThan(0);
    expect(mine().every((r) => r.dueAt.startsWith("2027-"))).toBe(true);
  });

  it("will not overwrite a file whose contract was read, or one that is not there", () => {
    const rt = createDemoRuntime({ env: {} });
    const pat = rt.actAs("processor");
    expect(enterFileDetails(rt.ctx, pat, typed(), "nope")).toEqual({
      ok: false,
      reason: "File not found",
    });
    const made = openNewFile(rt.ctx, pat, {
      address: null,
      parties: [],
      closingDate: null,
      origin: "test",
    });
    if (!made.ok) throw new Error(made.reason);
    rt.ctx.ledger.readings.r = {
      documentId: "r",
      fileId: made.value.fileId,
      aiKind: "purchase-contract",
      readAt: "2026-01-01T00:00:00.000Z",
      reads: [],
      fields: {},
    };
    expect(enterFileDetails(rt.ctx, pat, typed(), made.value.fileId)).toEqual({
      ok: false,
      reason: "A contract was read for this file. Settle its values on the review screen",
    });
  });
});

describe("openNewFile", () => {
  it("titles a file with no address 'New file (address to confirm)' and refuses a client", () => {
    const rt = createDemoRuntime({ env: {} });
    const made = openNewFile(rt.ctx, rt.actAs("processor"), {
      address: null,
      parties: [],
      closingDate: null,
      origin: "read from a contract",
    });
    if (!made.ok) throw new Error(made.reason);
    expect(rt.ctx.store.files.get(rt.ctx.tenantId, made.value.fileId)?.address).toBe(
      NEW_FILE_TITLE,
    );
    expect(
      openNewFile(rt.ctx, rt.users.client, {
        address: null,
        parties: [],
        closingDate: null,
        origin: "x",
      }).ok,
    ).toBe(false);
  });
});

describe("the state of a typed file", () => {
  it("is required, and must be a state or DC", () => {
    expect(checkTypedDetails(typed({ state: "" }))).toEqual({
      ok: false,
      problems: { state: "Choose the state." },
    });
    for (const bad of ["ZZ", "Texas", "T"]) {
      expect(checkTypedDetails(typed({ state: bad }))).toEqual({
        ok: false,
        problems: { state: "Choose a two-letter state, like WA." },
      });
    }
    expect(checkTypedDetails(typed({ state: " wa " }))).toMatchObject({
      ok: true,
      value: { state: "WA" },
    });
  });

  it("opens a Washington file with the escrow model, and keeps it through a restart", () => {
    const rt = createDemoRuntime({ env: {} });
    const pat = rt.actAs("processor");
    const made = enterFileDetails(
      rt.ctx,
      pat,
      typed({ address: "100 Example Way, Olympia, WA 98501", state: "WA" }),
    );
    if (!made.ok) throw new Error(made.reason);
    const id = made.value.fileId;
    expect(rt.ctx.store.files.get(rt.ctx.tenantId, id)).toMatchObject({
      state: "WA",
      statePracticeModel: "escrow",
      stateSource: "entered",
    });
    expect(detailsOfFile(rt.ctx, id)?.state).toBe("WA");
    const copy = importWorkspace(JSON.parse(JSON.stringify(exportWorkspace(rt.ctx))));
    expect(copy.store.files.get(copy.tenantId, id)).toMatchObject({
      state: "WA",
      statePracticeModel: "escrow",
    });
    const started = startFile(rt.ctx, pat, id);
    if (!started.ok) throw new Error(started.reason);
    expect(started.value.map((r) => r.code)).toContain("escrow-instructions");
  });

  it.each([
    ["CA", "escrow"],
    ["TX", "title-company"],
    ["NY", "attorney"],
  ] as const)("works the practice model for %s out as %s", (state, model) => {
    const rt = createDemoRuntime({ env: {} });
    const made = enterFileDetails(rt.ctx, rt.actAs("processor"), typed({ state }));
    if (!made.ok) throw new Error(made.reason);
    expect(rt.ctx.store.files.get(rt.ctx.tenantId, made.value.fileId)?.statePracticeModel).toBe(
      model,
    );
  });

  it("changes the state of a file still at intake, and says so in the audit entry", () => {
    const rt = createDemoRuntime({ env: {} });
    const pat = rt.actAs("processor");
    const made = enterFileDetails(rt.ctx, pat, typed());
    if (!made.ok) throw new Error(made.reason);
    const again = enterFileDetails(rt.ctx, pat, typed({ state: "WA" }), made.value.fileId);
    expect(again.ok).toBe(true);
    expect(rt.ctx.store.files.get(rt.ctx.tenantId, made.value.fileId)).toMatchObject({
      state: "WA",
      statePracticeModel: "escrow",
    });
    const last = rt.ctx.audit.list(rt.ctx.tenantId).at(-1);
    expect(last?.before).toContain("state TX");
    expect(last?.after).toContain("state WA");
  });
});

describe("openFileFromAddress", () => {
  it("opens a file with only the address: the state from the address, everything else unknown", () => {
    const rt = createDemoRuntime({ env: {} });
    const pat = rt.actAs("processor");
    const made = openFileFromAddress(rt.ctx, pat, "  14   Example Lane,  Round Rock, TX 78664 ");
    if (!made.ok) throw new Error(made.reason);
    const file = rt.ctx.store.files.get(rt.ctx.tenantId, made.value.fileId);
    expect(file).toMatchObject({
      address: "14 Example Lane, Round Rock, TX 78664",
      state: "TX",
      stateSource: "address",
      stage: "intake",
      parties: [],
      closingDate: UNKNOWN_CLOSING_DATE,
    });
    expect(rt.ctx.ledger.facts[made.value.fileId]?.purchasePriceCents).toBeNull();
    const last = rt.ctx.audit.list(rt.ctx.tenantId).at(-1);
    expect(last).toMatchObject({ action: "file.details-entered", actorId: pat.id });
    expect(last?.after).toContain("entered by");
  });

  it("leaves the state assumed when the address has none, so the file asks a person", () => {
    const rt = createDemoRuntime({ env: {} });
    const made = openFileFromAddress(rt.ctx, rt.actAs("processor"), "14 Example Lane");
    if (!made.ok) throw new Error(made.reason);
    expect(rt.ctx.store.files.get(rt.ctx.tenantId, made.value.fileId)?.stateSource).toBe("assumed");
  });

  it("turns away an empty, endless or odd address, and a person who may not start a file", () => {
    const rt = createDemoRuntime({ env: {} });
    const pat = rt.actAs("processor");
    const files = rt.ctx.store.files.list(rt.ctx.tenantId).length;
    expect(openFileFromAddress(rt.ctx, pat, "   ")).toEqual({
      ok: false,
      reason: "Enter the property address.",
    });
    expect(openFileFromAddress(rt.ctx, pat, "x".repeat(201))).toMatchObject({ ok: false });
    expect(openFileFromAddress(rt.ctx, pat, "14 Example\u0007Lane")).toMatchObject({ ok: false });
    expect(openFileFromAddress(rt.ctx, rt.actAs("client"), "14 Example Lane, TX")).toMatchObject({
      ok: false,
    });
    expect(rt.ctx.store.files.list(rt.ctx.tenantId)).toHaveLength(files);
  });
});
