import { DEFAULT_MAX_BYTES, DEFAULT_MAX_PAGES } from "@clearfile/docs";
import { describe, expect, it } from "vitest";
import {
  checkFileChoice,
  MAX_UPLOAD_BYTES,
  MAX_UPLOAD_PAGES,
  TOO_BIG_MESSAGE,
  UPLOAD_HELP,
  UPLOAD_KINDS,
} from "./upload-rules";

describe("upload rules", () => {
  it("match the limits of the PDF reader, so the screen never promises more than it reads", () => {
    expect(MAX_UPLOAD_BYTES).toBe(DEFAULT_MAX_BYTES);
    expect(MAX_UPLOAD_PAGES).toBe(DEFAULT_MAX_PAGES);
    expect(UPLOAD_HELP).toBe("PDF files only, up to 25 MB and 60 pages.");
  });

  it("offers the seven kinds the reader knows, in plain words", () => {
    expect(UPLOAD_KINDS.map((k) => k.label)).toEqual([
      "Payoff letter",
      "Title commitment",
      "Wire instructions",
      "HOA statement",
      "Tax bill",
      "Recording fees",
      "Purchase contract",
    ]);
  });

  it("checkFileChoice warns about a big file in the browser and says nothing otherwise", () => {
    expect(checkFileChoice(undefined)).toBeNull();
    expect(checkFileChoice({ size: 0 })).toBeNull();
    expect(checkFileChoice({ size: MAX_UPLOAD_BYTES })).toBeNull();
    expect(checkFileChoice({ size: MAX_UPLOAD_BYTES + 1 })).toBe(TOO_BIG_MESSAGE);
  });
});
