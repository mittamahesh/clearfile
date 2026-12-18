import { createDemoRuntime } from "@clearfile/workflows";
import { describe, expect, it } from "vitest";
import { fileSlug, resolveFileId } from "./file-resolve";

describe("fileSlug", () => {
  it("turns an address into the slug the Files screens use", () => {
    expect(fileSlug("48 Oak Ave")).toBe("48-oak-ave");
    expect(fileSlug("  9 Cedar Ct. ")).toBe("9-cedar-ct");
  });
});

describe("resolveFileId", () => {
  const { ctx } = createDemoRuntime({ env: {} });
  it("accepts the file id or the address slug", () => {
    expect(resolveFileId(ctx, "file-48-oak")).toBe("file-48-oak");
    expect(resolveFileId(ctx, "123-maple-st")).toBe("file-123-maple");
  });
  it("returns null for anything else", () => {
    expect(resolveFileId(ctx, "nope")).toBeNull();
    expect(resolveFileId(ctx, "")).toBeNull();
  });
});
