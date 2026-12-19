import { describe, expect, it } from "vitest";
import { ACTIONS, can } from "./permissions";
import { ROLES } from "./schemas";
import { makeUser, TENANT_A, TENANT_B } from "./testing";

const here = { tenantId: TENANT_A, fileId: "file-maple" };

describe("can", () => {
  it("refuses every action on another tenant's resource, for every role", () => {
    for (const role of ROLES) {
      const user = makeUser({ role, fileId: "file-maple" });
      for (const action of ACTIONS) {
        expect(can(user, action, { tenantId: TENANT_B, fileId: "file-maple" })).toBe(false);
      }
    }
  });

  it("lets a processor work files and draft, but not sign off, waive or approve money", () => {
    const p = makeUser({ role: "processor" });
    for (const a of [
      "file:create",
      "file:advance",
      "draft:create",
      "draft:send",
      "money:prepare",
      "money:callback",
    ] as const) {
      expect(can(p, a, here)).toBe(true);
    }
    for (const a of [
      "settlement:signoff",
      "requirement:waive",
      "money:approve",
      "payoff:enter",
      "audit:read",
    ] as const) {
      expect(can(p, a, here)).toBe(false);
    }
  });

  it("lets closers and managers sign off, waive, approve money and read the audit log", () => {
    for (const role of ["closer", "manager"] as const) {
      const u = makeUser({ role });
      for (const a of [
        "settlement:signoff",
        "requirement:waive",
        "money:approve",
        "payoff:enter",
        "audit:read",
      ] as const) {
        expect(can(u, a, here)).toBe(true);
      }
    }
  });

  it("gives a client only status:read, and only for its own file", () => {
    const client = makeUser({ role: "client", fileId: "file-maple" });
    for (const action of ACTIONS) {
      expect(can(client, action, here)).toBe(action === "status:read");
    }
    expect(can(client, "status:read", { tenantId: TENANT_A, fileId: "file-other" })).toBe(false);
    expect(can(client, "status:read", { tenantId: TENANT_A })).toBe(false);
  });

  it("refuses a client link that names no file", () => {
    const client = makeUser({ role: "client" });
    expect(can(client, "status:read", here)).toBe(false);
  });
});
