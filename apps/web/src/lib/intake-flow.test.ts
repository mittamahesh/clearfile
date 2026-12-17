import { describe, expect, it } from "vitest";
import { SAMPLE_INTAKE } from "./demo-data";
import {
  INITIAL_INTAKE,
  type IntakeState,
  intakeReducer,
  MAX_BYTES,
  unresolvedFields,
  validateUpload,
} from "./intake-flow";

describe("validateUpload", () => {
  it("accepts contracts and photos", () => {
    for (const name of ["a.pdf", "A.PDF", "deal.docx", "scan.JPG", "page.tiff"]) {
      expect(validateUpload(name, 1000)).toBeNull();
    }
  });

  it("explains empty, huge and unreadable files in plain words", () => {
    expect(validateUpload("a.pdf", 0)).toMatch(/empty/);
    expect(validateUpload("a.pdf", MAX_BYTES + 1)).toMatch(/25 MB/);
    expect(validateUpload("a.exe", 1000)).toMatch(/PDFs, Word files/);
  });
});

describe("intakeReducer", () => {
  it("starts idle, then reads a dropped file", () => {
    const next = intakeReducer(INITIAL_INTAKE, { type: "drop", fileName: "a.pdf", size: 10 });
    expect(next).toEqual({ phase: "reading", fileName: "a.pdf" });
  });

  it("goes to an error with the reason for a bad file", () => {
    const next = intakeReducer(INITIAL_INTAKE, { type: "drop", fileName: "a.exe", size: 10 });
    expect(next.phase).toBe("error");
  });

  it("reads pasted text but turns away anything too short", () => {
    expect(intakeReducer(INITIAL_INTAKE, { type: "paste", text: "hi" }).phase).toBe("error");
    const long = "Purchase price of $485,000 for 310 Birch Ln, closing January 8.";
    expect(intakeReducer(INITIAL_INTAKE, { type: "paste", text: long })).toEqual({
      phase: "reading",
      fileName: "Pasted text",
    });
  });

  it("finishes reading only from the reading state", () => {
    const reading: IntakeState = { phase: "reading", fileName: "a.pdf" };
    expect(intakeReducer(reading, { type: "read-done" })).toEqual({
      phase: "ready",
      fileName: "a.pdf",
      choices: {},
    });
    expect(intakeReducer(INITIAL_INTAKE, { type: "read-done" })).toBe(INITIAL_INTAKE);
  });

  it("records a choice only once the read is ready", () => {
    const ready: IntakeState = { phase: "ready", fileName: "a.pdf", choices: {} };
    const chosen = intakeReducer(ready, { type: "choose", field: "HOA", value: "No HOA" });
    expect(chosen).toMatchObject({ choices: { HOA: "No HOA" } });
    expect(intakeReducer(INITIAL_INTAKE, { type: "choose", field: "HOA", value: "No HOA" })).toBe(
      INITIAL_INTAKE,
    );
  });

  it("lets a person change their mind", () => {
    let state: IntakeState = { phase: "ready", fileName: "a.pdf", choices: {} };
    state = intakeReducer(state, { type: "choose", field: "HOA", value: "No HOA" });
    state = intakeReducer(state, { type: "choose", field: "HOA", value: "Yes, Birchwood HOA" });
    expect(state).toMatchObject({ choices: { HOA: "Yes, Birchwood HOA" } });
  });

  it("resets to idle", () => {
    expect(intakeReducer({ phase: "error", message: "x" }, { type: "reset" })).toEqual(
      INITIAL_INTAKE,
    );
  });
});

describe("unresolvedFields", () => {
  it("lists fields where reads disagree and nobody has chosen", () => {
    expect(unresolvedFields(SAMPLE_INTAKE.fields, {})).toEqual(["HOA"]);
    expect(unresolvedFields(SAMPLE_INTAKE.fields, { HOA: "No HOA" })).toEqual([]);
  });

  it("never treats an unknown value as resolved", () => {
    expect(unresolvedFields([{ label: "Price", choices: ["A", "B"] }], { Other: "A" })).toEqual([
      "Price",
    ]);
  });
});
