import { FIELDS_BY_KIND } from "@clearfile/ai";
import { DEFAULT_MAX_BYTES, DEFAULT_MAX_PAGES } from "@clearfile/docs";
import { describe, expect, it } from "vitest";
import {
  checkFileChoice,
  MAX_SCAN_PAGES,
  MAX_UPLOAD_BYTES,
  MAX_UPLOAD_PAGES,
  PRIVACY_NOTICE,
  TOO_BIG_MESSAGE,
  UPLOAD_HELP,
  UPLOAD_KINDS,
} from "./upload-rules";

describe("upload rules", () => {
  it("match the limits of the PDF reader, so the screen never promises more than it reads", () => {
    expect(MAX_UPLOAD_BYTES).toBe(DEFAULT_MAX_BYTES);
    expect(MAX_UPLOAD_PAGES).toBe(DEFAULT_MAX_PAGES);
    expect(UPLOAD_HELP).toBe(
      "PDF files only, up to 25 MB and 60 pages. Up to 10 pages may be scans.",
    );
    expect(MAX_SCAN_PAGES).toBe(10);
  });

  it("tells a person that a picture of a scanned page is sent out, as well as the text", () => {
    expect(PRIVACY_NOTICE).toBe(
      "In live mode the text of this file is sent to an outside AI service to be read. For scanned pages, a picture of the page is sent too.",
    );
  });

  it("offers every kind the reader knows, in plain words", () => {
    expect(UPLOAD_KINDS.map((k) => k.label)).toEqual([
      "Payoff letter",
      "Title commitment",
      "Wire instructions",
      "HOA statement",
      "Tax bill",
      "Recording fees",
      "Purchase contract",
      "Lien search report",
      "City or county reply (permits, code, utilities)",
      "Assessor record",
    ]);
    expect(UPLOAD_KINDS.map((k) => k.value).sort()).toEqual(Object.keys(FIELDS_BY_KIND).sort());
  });

  it("checkFileChoice warns about a big file in the browser and says nothing otherwise", () => {
    expect(checkFileChoice(undefined)).toBeNull();
    expect(checkFileChoice({ size: 0 })).toBeNull();
    expect(checkFileChoice({ size: MAX_UPLOAD_BYTES })).toBeNull();
    expect(checkFileChoice({ size: MAX_UPLOAD_BYTES + 1 })).toBe(TOO_BIG_MESSAGE);
  });
});
