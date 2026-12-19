import { describe, expect, it } from "vitest";
import {
  INITIAL_INTAKE,
  intakeReducer,
  MAX_BYTES,
  notReadYetProblem,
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
    expect(intakeReducer(INITIAL_INTAKE, { type: "drop", fileName: "a.pdf", size: 10 })).toEqual({
      phase: "reading",
      fileName: "a.pdf",
    });
  });

  it("says plainly that Word files and photos are not read yet", () => {
    for (const [fileName, message] of [
      ["deal.docx", /^Word files are not read yet\./],
      ["Deal.DOC", /^Word files are not read yet\./],
      ["scan.JPG", /^Photos are not read yet\./],
      ["page.tiff", /^Photos are not read yet\./],
    ] as const) {
      const next = intakeReducer(INITIAL_INTAKE, { type: "drop", fileName, size: 100 });
      expect(next.phase === "error" && next.message).toMatch(message);
    }
    expect(notReadYetProblem("a.pdf")).toBeNull();
  });

  it("turns away a file the server cannot take yet, in plain words", () => {
    const big = intakeReducer(INITIAL_INTAKE, { type: "drop", fileName: "a.pdf", size: 5_000_000 });
    expect(big).toEqual({
      phase: "error",
      message: "That file is too big for this server. Use a PDF under 4 MB for now.",
    });
    // Over 25 MB keeps its own, older message.
    const huge = intakeReducer(INITIAL_INTAKE, {
      type: "drop",
      fileName: "a.pdf",
      size: MAX_BYTES + 1,
    });
    expect(huge.phase === "error" && huge.message).toMatch(/25 MB/);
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

  it("shows why a read failed, and resets to idle", () => {
    const reading = { phase: "reading", fileName: "a.pdf" } as const;
    expect(intakeReducer(reading, { type: "failed", message: "No contract." })).toEqual({
      phase: "error",
      message: "No contract.",
    });
    expect(intakeReducer(reading, { type: "reset" })).toEqual(INITIAL_INTAKE);
  });
});
