import { describe, expect, it } from "vitest";
import { fileById } from "./demo-data";

describe("fileById", () => {
  it("reads a file's address from the real workspace", () => {
    expect(fileById("file-123-maple")).toEqual({ id: "file-123-maple", address: "123 Maple St" });
  });

  it("is undefined for a file that does not exist", () => {
    expect(fileById("file-nope")).toBeUndefined();
  });
});
