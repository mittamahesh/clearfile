import { addDays, UNKNOWN_CLOSING_DATE } from "@clearfile/core";
import { createDemoRuntime } from "@clearfile/workflows";
import { describe, expect, it } from "vitest";
import { todayLocal } from "./basics";
import { buildFileDetail } from "./file-model";
import {
  checkStatusToken,
  clientUserFor,
  expiryFor,
  fileForToken,
  makeStatusToken,
} from "./status-token";

const env = { CLEARFILE_LINK_SECRET: "test-secret" };
const rt = () => createDemoRuntime({ env: {} });

describe("a status link for a file with no closing date", () => {
  it("expires 30 days from today, not decades after a placeholder", () => {
    expect(expiryFor(UNKNOWN_CLOSING_DATE)).toBe(addDays(todayLocal(), 30));
    expect(expiryFor(UNKNOWN_CLOSING_DATE).startsWith("2099")).toBe(false);
    expect(expiryFor(UNKNOWN_CLOSING_DATE).startsWith("2100")).toBe(false);
  });
});

describe("makeStatusToken and checkStatusToken", () => {
  it("opens the file it was made for, until 30 days after closing", () => {
    const token = makeStatusToken("file-123-maple", "2026-12-22", env);
    expect(token.split(".")).toHaveLength(3);
    expect(expiryFor("2026-12-22")).toBe("2027-01-21");
    expect(checkStatusToken(token, "2026-12-17", env)).toEqual({
      ok: true,
      fileId: "file-123-maple",
    });
    expect(checkStatusToken(token, "2027-01-21", env).ok).toBe(true);
    expect(checkStatusToken(token, "2027-01-22", env).ok).toBe(false);
  });

  it("refuses a link pointed at another file, a changed date, or a different secret", () => {
    const token = makeStatusToken("file-123-maple", "2026-12-22", env);
    const [, expiry = "", signature = ""] = token.split(".");
    expect(checkStatusToken(`file-48-oak.${expiry}.${signature}`, "2026-12-17", env).ok).toBe(
      false,
    );
    expect(checkStatusToken(`file-123-maple.2030-01-01.${signature}`, "2026-12-17", env).ok).toBe(
      false,
    );
    expect(checkStatusToken(token, "2026-12-17", { CLEARFILE_LINK_SECRET: "other" }).ok).toBe(
      false,
    );
  });

  it("refuses anything that is not a token", () => {
    for (const bad of ["", "abc", "a.b", "a.b.c.d", "file-123-maple.2027-01-21.", "maple-7kq2xv"]) {
      expect(checkStatusToken(bad, "2026-12-17", env)).toEqual({ ok: false });
    }
  });

  it("falls back to the demo secret when none is set", () => {
    const token = makeStatusToken("file-123-maple", "2026-12-22", {});
    expect(checkStatusToken(token, "2026-12-17", {}).ok).toBe(true);
  });
});

describe("when no secret is configured", () => {
  const none = {};

  it("still works within one process", () => {
    const token = makeStatusToken("file-123-maple", "2026-12-22", none);
    expect(checkStatusToken(token, "2026-12-17", none).ok).toBe(true);
    expect(checkStatusToken(token, "2026-12-17", { CLEARFILE_LINK_SECRET: "" }).ok).toBe(true);
  });

  it("does not use any secret that is written in the code", () => {
    const forged = makeStatusToken("file-123-maple", "2026-12-22", {
      CLEARFILE_LINK_SECRET: "clearfile-demo-link-secret",
    });
    expect(checkStatusToken(forged, "2026-12-17", none).ok).toBe(false);
  });

  it("does not accept a link made with a configured secret", () => {
    const token = makeStatusToken("file-123-maple", "2026-12-22", env);
    expect(checkStatusToken(token, "2026-12-17", none).ok).toBe(false);
  });
});

describe("clientUserFor and fileForToken", () => {
  it("makes one read-only client user per file and reuses it", () => {
    const { ctx } = rt();
    const first = clientUserFor(ctx, "file-123-maple");
    expect(first).toMatchObject({ role: "client", fileId: "file-123-maple" });
    expect(clientUserFor(ctx, "file-123-maple")).toEqual(first);
    expect(clientUserFor(ctx, "file-48-oak")?.id).not.toBe(first?.id);
    expect(clientUserFor(ctx, "file-not-there")).toBeUndefined();
  });

  it("maps a good token to its file and everything else to nothing", () => {
    const { ctx } = rt();
    const token = makeStatusToken("file-123-maple", "2026-12-22", env);
    expect(fileForToken(ctx, token, "2026-12-17", env)).toBe("file-123-maple");
    expect(fileForToken(ctx, "nonsense", "2026-12-17", env)).toBeNull();
    expect(fileForToken(ctx, token, "2028-01-01", env)).toBeNull();
    const ghost = makeStatusToken("file-ghost", "2026-12-22", env);
    expect(fileForToken(ctx, ghost, "2026-12-17", env)).toBeNull();
  });

  it("lets the client link read the client view and nothing staff-only", () => {
    const { ctx } = rt();
    const client = clientUserFor(ctx, "file-123-maple");
    const detail = buildFileDetail(ctx, "file-123-maple");
    expect(detail?.client.status.label).toBeTruthy();
    expect(JSON.stringify(detail?.client)).not.toMatch(/Pat Processor|queue|payoff|routing/i);
    expect(client?.role).toBe("client");
  });
});
