import { verifyChain } from "@clearfile/core";
import { describe, expect, it } from "vitest";
import {
  changeFileState,
  DEFAULT_FILE_STATE,
  enteredState,
  stateFromReading,
  stateNotice,
} from "./file-state";
import { startFile } from "./intake";
import { openNewFile } from "./new-file";
import { createDemoRuntime } from "./runtime";

const opened = (address: string | null, state?: string) => {
  const rt = createDemoRuntime({ env: {} });
  const pat = rt.actAs("processor");
  const made = openNewFile(rt.ctx, pat, {
    address,
    parties: [{ role: "buyer", name: "Bea Example" }],
    closingDate: "2027-03-12",
    origin: "test",
    ...(state === undefined ? {} : { state }),
  });
  if (!made.ok) throw new Error(made.reason);
  const file = () => rt.ctx.store.files.get(rt.ctx.tenantId, made.value.fileId);
  return { rt, pat, id: made.value.fileId, file };
};

describe("stateFromReading", () => {
  it("takes the state and its practice model from the address", () => {
    expect(stateFromReading("100 Example Way, Olympia, WA 98501")).toEqual({
      state: "WA",
      statePracticeModel: "escrow",
      stateSource: "address",
    });
    expect(stateFromReading("200 Sample Road, Round Rock, TX 78664")).toMatchObject({
      state: "TX",
      statePracticeModel: "title-company",
    });
    expect(stateFromReading("300 Example Blvd, Sacramento, CA 95814")).toMatchObject({
      state: "CA",
      statePracticeModel: "escrow",
    });
  });

  it("uses the office's home state, marked as assumed, only when the address has none", () => {
    for (const none of [null, "100 Example Way", "100 Example Way, Olympia"]) {
      expect(stateFromReading(none)).toEqual({
        state: DEFAULT_FILE_STATE,
        statePracticeModel: "title-company",
        stateSource: "assumed",
      });
    }
  });
});

describe("stateNotice", () => {
  it("speaks only while the state is assumed", () => {
    expect(stateNotice({ state: "TX", stateSource: "assumed" })).toBe(
      "State not found in the address: set to TX. Change it.",
    );
    for (const stateSource of ["address", "entered", undefined] as const) {
      expect(stateNotice({ state: "TX", stateSource })).toBeNull();
    }
  });
});

describe("openNewFile", () => {
  it("opens a Washington file with the escrow model from its address", () => {
    const { file } = opened("100 Example Way, Olympia, WA 98501");
    expect(file()).toMatchObject({
      state: "WA",
      statePracticeModel: "escrow",
      stateSource: "address",
    });
  });

  it("keeps a state a person entered, whatever the address says", () => {
    const { file } = opened("100 Example Way, Olympia, WA 98501", "OR");
    expect(file()).toMatchObject({ state: "OR", stateSource: "entered" });
  });

  it("opens with an assumed state when there is no address yet", () => {
    const { file } = opened(null);
    expect(file()).toMatchObject({ state: "TX", stateSource: "assumed" });
  });
});

describe("changeFileState", () => {
  it("changes the state, works the practice model out again and writes the audit entry", () => {
    const { rt, pat, id, file } = opened("100 Example Way");
    expect(changeFileState(rt.ctx, pat, id, " wa ")).toEqual({ ok: true, value: { state: "WA" } });
    expect(file()).toMatchObject({
      state: "WA",
      statePracticeModel: "escrow",
      stateSource: "entered",
    });
    expect(stateNotice(file() ?? { state: "WA" })).toBeNull();
    const events = rt.ctx.audit
      .list(rt.ctx.tenantId)
      .filter((e) => e.action === "file.state-changed");
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      actorId: pat.id,
      subject: { type: "file", id },
      before: "TX (assumed, not in the address)",
      after: "WA (entered by Pat Processor)",
    });
    expect(verifyChain(rt.ctx.audit.list(rt.ctx.tenantId)).ok).toBe(true);
  });

  it("confirming the assumed state keeps it and clears the notice", () => {
    const { rt, pat, id, file } = opened(null);
    expect(changeFileState(rt.ctx, pat, id, "TX").ok).toBe(true);
    expect(file()).toMatchObject({ state: "TX", stateSource: "entered" });
    // Saying the same thing again changes nothing and adds nothing to the audit trail.
    expect(changeFileState(rt.ctx, pat, id, "TX").ok).toBe(true);
    expect(
      rt.ctx.audit.list(rt.ctx.tenantId).filter((e) => e.action === "file.state-changed"),
    ).toHaveLength(1);
  });

  it("says where a state came from when it was read from the address or set long ago", () => {
    const fromAddress = opened("100 Example Way, Olympia, WA 98501");
    changeFileState(fromAddress.rt.ctx, fromAddress.pat, fromAddress.id, "OR");
    const earlier = opened("100 Example Way, Olympia, WA 98501");
    const legacy = earlier.file();
    if (legacy === undefined) throw new Error("file missing");
    const { stateSource: _dropped, ...settled } = legacy;
    earlier.rt.ctx.store.files.put(earlier.rt.ctx.tenantId, settled);
    changeFileState(earlier.rt.ctx, earlier.pat, earlier.id, "OR");
    const before = (r: typeof fromAddress) =>
      r.rt.ctx.audit.list(r.rt.ctx.tenantId).find((e) => e.action === "file.state-changed")?.before;
    expect(before(fromAddress)).toBe("WA (read from the address)");
    expect(before(earlier)).toBe("WA (set when the file was opened)");
  });

  it("refuses a code that is not a state, a client, a missing file and a started file", () => {
    const { rt, pat, id, file } = opened("100 Example Way");
    for (const bad of ["", "ZZ", "Washington", "W"]) {
      expect(changeFileState(rt.ctx, pat, id, bad)).toEqual({
        ok: false,
        reason: "Choose a two-letter state, like WA.",
      });
    }
    expect(file()?.state).toBe("TX");
    expect(changeFileState(rt.ctx, rt.users.client, id, "WA")).toEqual({
      ok: false,
      reason: "A client cannot change a file",
    });
    expect(changeFileState(rt.ctx, pat, "nope", "WA")).toEqual({
      ok: false,
      reason: "File not found",
    });
    expect(changeFileState(rt.ctx, pat, "file-123-maple", "WA")).toEqual({
      ok: false,
      reason: "The file has started, so its state is fixed here",
    });
    expect(rt.ctx.audit.list(rt.ctx.tenantId).some((e) => e.action === "file.state-changed")).toBe(
      false,
    );
  });
});

describe("starting a file whose state is assumed", () => {
  it("holds the file until a person confirms the state, then builds the checklist for it", () => {
    const { rt, pat, id } = opened("100 Example Way");
    // Buyer and seller names are needed too: give the file both.
    const file = rt.ctx.store.files.get(rt.ctx.tenantId, id);
    if (file === undefined) throw new Error("file missing");
    rt.ctx.store.files.put(rt.ctx.tenantId, {
      ...file,
      parties: [...file.parties, { role: "seller", name: "Sam Example" }],
    });
    expect(startFile(rt.ctx, pat, id)).toEqual({
      ok: false,
      reason: "Confirm the state first. State not found in the address: set to TX. Change it.",
    });
    changeFileState(rt.ctx, pat, id, "WA");
    const started = startFile(rt.ctx, pat, id);
    if (!started.ok) throw new Error(started.reason);
    const codes = started.value.map((r) => r.code);
    expect(codes).toContain("escrow-instructions");
    expect(started.value.find((r) => r.code === "closing-attendees")?.label).toContain(
      "escrow officer",
    );
  });
});

describe("enteredState", () => {
  it("is the state with its practice model, marked as entered", () => {
    expect(enteredState("NY")).toEqual({
      state: "NY",
      statePracticeModel: "attorney",
      stateSource: "entered",
    });
  });
});
