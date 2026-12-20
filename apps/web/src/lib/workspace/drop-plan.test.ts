import { describe, expect, it } from "vitest";
import { INTAKE_MAX_BYTES } from "../intake-limits";
import {
  checkDropFile,
  DROP_TOO_BIG_MESSAGE,
  EMPTY_FILE_MESSAGE,
  MAX_DROP_FILES,
  NOT_A_PDF_MESSAGE,
  orderForDrop,
} from "./drop-plan";

describe("checkDropFile", () => {
  it("lets a PDF under the limit through, whatever the case of its name", () => {
    expect(checkDropFile({ name: "payoff.pdf", size: 1000 })).toBeNull();
    expect(checkDropFile({ name: "PAYOFF.PDF", size: INTAKE_MAX_BYTES })).toBeNull();
  });

  it("turns away an empty file, a file over the limit and a file that is not a PDF, in plain words", () => {
    expect(checkDropFile({ name: "a.pdf", size: 0 })).toBe(EMPTY_FILE_MESSAGE);
    const big = checkDropFile({ name: "a.pdf", size: INTAKE_MAX_BYTES + 1 });
    expect(big).toBe(DROP_TOO_BIG_MESSAGE);
    expect(big).toContain("under 4 MB");
    expect(big).toContain("Split it");
    expect(checkDropFile({ name: "notes.txt", size: 10 })).toBe(NOT_A_PDF_MESSAGE);
  });

  it("says Word files and photos are not read yet", () => {
    expect(checkDropFile({ name: "deal.docx", size: 10 })).toContain("Word files are not read yet");
    expect(checkDropFile({ name: "photo.JPG", size: 10 })).toContain("Photos are not read yet");
  });

  it("keeps the limit on how many files one drop takes in line with the screen", () => {
    expect(MAX_DROP_FILES).toBe(12);
  });
});

describe("orderForDrop", () => {
  it("puts contract-looking names first and keeps every other order", () => {
    const names = ["payoff.pdf", "tax.pdf", "Purchase Agreement.pdf", "hoa.pdf", "contract-v2.pdf"];
    expect(orderForDrop(names.map((name) => ({ name }))).map((f) => f.name)).toEqual([
      "Purchase Agreement.pdf",
      "contract-v2.pdf",
      "payoff.pdf",
      "tax.pdf",
      "hoa.pdf",
    ]);
  });

  it("changes nothing when no name looks like a contract, and nothing is lost", () => {
    const files = [{ name: "b.pdf" }, { name: "a.pdf" }];
    expect(orderForDrop(files)).toEqual(files);
    expect(orderForDrop([])).toEqual([]);
  });
});
