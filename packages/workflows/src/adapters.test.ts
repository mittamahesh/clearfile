import { getDocument } from "@clearfile/fixtures";
import { describe, expect, it } from "vitest";
import {
  aiKindOf,
  attachmentFromFixture,
  fixtureMail,
  toCoreKind,
  toDocumentInput,
} from "./adapters";
import { money, shortDate } from "./format";

const doc = (kind: Parameters<typeof aiKindOf>[0]["kind"], first = "") => ({
  id: "d",
  tenantId: "t",
  fileId: "f",
  kind,
  pages: [[first]],
});

describe("document kinds", () => {
  it("maps fixture kinds to core kinds", () => {
    expect(toCoreKind("hoa-statement")).toBe("hoa-letter");
    expect(toCoreKind("tax-bill")).toBe("other");
    expect(toCoreKind("payoff-letter")).toBe("payoff-letter");
  });

  it("keeps the lien search, city or county reply and assessor kinds as themselves", () => {
    for (const kind of [
      "lien-search-report",
      "municipal-search-response",
      "assessor-record",
    ] as const) {
      expect(toCoreKind(kind)).toBe(kind);
      expect(aiKindOf(doc(kind))).toBe(kind);
    }
  });

  it("marks the pages a model transcribed from a picture, and no others", () => {
    const stored = {
      id: "d",
      tenantId: "t",
      fileId: "f",
      kind: "other" as const,
      pages: [["a"], ["b"]],
    };
    expect(toDocumentInput(stored, "tax-bill").pages).toEqual([
      { page: 1, lines: ["a"] },
      { page: 2, lines: ["b"] },
    ]);
    expect(toDocumentInput(stored, "tax-bill", [2]).pages).toEqual([
      { page: 1, lines: ["a"] },
      { page: 2, lines: ["b"], source: "scan" },
    ]);
  });

  it("finds the AI kind for what is stored, telling 'other' apart by its printed label", () => {
    expect(aiKindOf(doc("hoa-letter"))).toBe("hoa-statement");
    expect(aiKindOf(doc("commitment"))).toBe("commitment");
    expect(aiKindOf(doc("other", "Total tax due: $1.00"))).toBe("tax-bill");
    expect(aiKindOf(doc("other", "Estimated recording fees: $1.00"))).toBe("recording-fees");
    expect(aiKindOf(doc("other", "Email: Hello"))).toBeNull();
    expect(aiKindOf(doc("closing-disclosure"))).toBeNull();
  });

  it("round-trips a fixture into the AI's page shape", () => {
    const fixture = getDocument("doc-payoff-maple");
    const stored = { ...attachmentFromFixture(fixture), tenantId: "t", fileId: "f" };
    const input = toDocumentInput(stored, "payoff-letter");
    expect(input.pages).toEqual(fixture.pages);
  });

  it("shapes a fixture email as the inbox receives it", () => {
    const mail = fixtureMail("email-maple-wire-change");
    expect(mail.attachments.map((a) => a.id)).toEqual(["doc-wire-maple-changed"]);
    expect(mail.receivedAt).toBe("2026-12-16T21:40:00Z");
  });
});

describe("formatting", () => {
  it("shows money in dollars and unknown as 'unknown', never $0.00", () => {
    expect(money(21_243_860)).toBe("$212,438.60");
    expect(money(null)).toBe("unknown");
    expect(money(1.5)).toBe("unknown");
  });

  it("shows dates briefly and leaves anything else alone", () => {
    expect(shortDate("2026-12-22")).toBe("Dec 22, 2026");
    expect(shortDate("2026-13-22")).toBe("2026-13-22");
    expect(shortDate("soon")).toBe("soon");
  });
});
