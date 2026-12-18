import { describe, expect, it } from "vitest";
import {
  ApprovalSchema,
  AuditEventSchema,
  DocumentSchema,
  DraftMessageSchema,
  ExtractedValueSchema,
  QueueItemSchema,
  RequirementSchema,
  TenantSchema,
  TitleFileSchema,
  UserSchema,
} from "./schemas";
import { makeDocument, makeFile, makeUser } from "./testing";

describe("schemas", () => {
  it("accepts the sample entities", () => {
    expect(TitleFileSchema.safeParse(makeFile()).success).toBe(true);
    expect(UserSchema.safeParse(makeUser()).success).toBe(true);
    expect(DocumentSchema.safeParse(makeDocument()).success).toBe(true);
    expect(TenantSchema.safeParse({ id: "t", name: "Acme Title" }).success).toBe(true);
  });

  it("knows the lien search, city or county reply and assessor kinds, and still rejects others", () => {
    for (const kind of ["lien-search-report", "municipal-search-response", "assessor-record"]) {
      expect(DocumentSchema.safeParse({ ...makeDocument(), kind }).success).toBe(true);
    }
    expect(DocumentSchema.safeParse({ ...makeDocument(), kind: "tax-bill" }).success).toBe(false);
  });

  it("rejects a file with a bad date, stage or state", () => {
    expect(TitleFileSchema.safeParse(makeFile({ closingDate: "2026-02-30" })).success).toBe(false);
    expect(TitleFileSchema.safeParse({ ...makeFile(), stage: "done" }).success).toBe(false);
    expect(TitleFileSchema.safeParse(makeFile({ state: "Texas" })).success).toBe(false);
  });

  it("rejects an unknown role", () => {
    expect(UserSchema.safeParse({ ...makeUser(), role: "admin" }).success).toBe(false);
  });

  describe("ExtractedValue", () => {
    it("accepts an accepted value with a quote and page", () => {
      const v = {
        value: 201900.18,
        quote: "Payoff amount: $201,900.18",
        page: 1,
        status: "accepted",
      };
      expect(ExtractedValueSchema.safeParse(v).success).toBe(true);
    });

    it("accepts an unknown value only when it is null", () => {
      const unknown = { value: null, quote: "", page: 1, status: "unknown" };
      expect(ExtractedValueSchema.safeParse(unknown).success).toBe(true);
      expect(ExtractedValueSchema.safeParse({ ...unknown, value: 0 }).success).toBe(false);
    });

    it("rejects an accepted value with no quote or no value", () => {
      const base = { value: "x", quote: "x", page: 1, status: "accepted" };
      expect(ExtractedValueSchema.safeParse({ ...base, quote: "  " }).success).toBe(false);
      expect(ExtractedValueSchema.safeParse({ ...base, value: null }).success).toBe(false);
    });

    it("rejects page zero", () => {
      const v = { value: "x", quote: "x", page: 0, status: "needs-human" };
      expect(ExtractedValueSchema.safeParse(v).success).toBe(false);
    });

    it("lets a needs-human value keep a candidate", () => {
      const v = { value: "maybe", quote: "may be", page: 2, status: "needs-human" };
      expect(ExtractedValueSchema.safeParse(v).success).toBe(true);
    });
  });

  it("validates requirement, queue item, approval, draft and audit event shapes", () => {
    const req = {
      id: "r1",
      tenantId: "t",
      fileId: "f",
      code: "commitment",
      label: "Title commitment",
      documentKind: "commitment",
      ownerRole: "processor",
      dueAt: "2026-03-01",
      status: "open",
    };
    expect(RequirementSchema.safeParse(req).success).toBe(true);
    const item = {
      id: "q1",
      tenantId: "t",
      fileId: "f",
      reason: "Overdue",
      severity: "high",
      owner: "processor",
      dueAt: null,
      source: { type: "requirement", id: "r1" },
    };
    expect(QueueItemSchema.safeParse(item).success).toBe(true);
    const approval = {
      id: "a1",
      tenantId: "t",
      subject: { type: "draft", id: "d1" },
      requestedBy: "u1",
      requiredApprovers: 2,
      approvals: [],
      status: "pending",
    };
    expect(ApprovalSchema.safeParse(approval).success).toBe(true);
    expect(ApprovalSchema.safeParse({ ...approval, requiredApprovers: 0 }).success).toBe(false);
    const draft = {
      id: "d1",
      tenantId: "t",
      fileId: "f",
      to: "hoa@example.com",
      subject: "Status",
      body: "Hello",
      createdBy: "u1",
      status: "draft",
    };
    expect(DraftMessageSchema.safeParse(draft).success).toBe(true);
    expect(DraftMessageSchema.safeParse({ ...draft, status: "queued" }).success).toBe(false);
    const event = {
      id: "e1",
      tenantId: "t",
      seq: 0,
      actorId: "u1",
      action: "file.created",
      subject: { type: "file", id: "f" },
      before: null,
      after: "intake",
      at: "2026-03-02T09:00:00.000Z",
      prevHash: "0",
      hash: "h",
    };
    expect(AuditEventSchema.safeParse(event).success).toBe(true);
    expect(AuditEventSchema.safeParse({ ...event, at: "yesterday" }).success).toBe(false);
  });
});
