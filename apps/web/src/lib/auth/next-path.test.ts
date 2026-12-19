import { describe, expect, it } from "vitest";
import { HOME, safeNextPath } from "./next-path";

describe("safeNextPath", () => {
  it("keeps a path on this site, with its query", () => {
    expect(safeNextPath("/files/file-123-maple")).toBe("/files/file-123-maple");
    expect(safeNextPath("/files?state=empty&x=1")).toBe("/files?state=empty&x=1");
    expect(safeNextPath("/money")).toBe("/money");
  });

  it("drops a hash and tidies dot segments", () => {
    expect(safeNextPath("/files/a#top")).toBe("/files/a");
    expect(safeNextPath("/files/../money")).toBe("/money");
  });

  it("sends anything that is not a site path home", () => {
    for (const raw of [
      undefined,
      null,
      "",
      "files",
      "https://evil.example",
      "http://evil.example/files",
      "HTTPS://evil.example",
      "//evil.example",
      "//evil.example/path",
      "///evil.example",
      "/\\evil.example",
      "\\\\evil.example",
      "\\/evil.example",
      "javascript:alert(1)",
      "JaVaScRiPt:alert(1)",
      "data:text/html,x",
      " https://evil.example",
      "mailto:a@b.test",
    ]) {
      expect(safeNextPath(raw), String(raw)).toBe(HOME);
    }
  });

  it("sends encoded tricks home, however many times they are encoded", () => {
    for (const raw of [
      "/%2Fevil.example",
      "/%2fevil.example",
      "%2F%2Fevil.example",
      "/%5Cevil.example",
      "/%5cevil.example",
      "/%255Cevil.example",
      "/%25255Cevil.example",
      "/%252F%252Fevil.example",
      "/%0d%0aLocation:%20https://evil.example",
      "/%09/evil.example",
      "/%00",
      "/%E0%A4%A",
      "/a%20b",
    ]) {
      expect(safeNextPath(raw), raw).toBe(HOME);
    }
  });

  it("sends spaces, tabs, new lines and control characters home", () => {
    for (const raw of [
      "/ files",
      "/\tfiles",
      "/files\n",
      "/files\r\nX: y",
      "/fi\u0000les",
      "/fi\u007fles",
    ]) {
      expect(safeNextPath(raw), JSON.stringify(raw)).toBe(HOME);
    }
  });

  it("does not send a person back to the sign-in page", () => {
    for (const raw of ["/login", "/login?next=/files", "/login/", "/login/x"]) {
      expect(safeNextPath(raw), raw).toBe(HOME);
    }
    expect(safeNextPath("/loginx")).toBe("/loginx");
  });

  it("sends a very long value home", () => {
    expect(safeNextPath(`/${"a".repeat(2000)}`)).toBe(HOME);
  });
});
