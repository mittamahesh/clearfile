import { listEvalCases } from "@clearfile/fixtures";
import { describe, expect, it } from "vitest";
import { findWrongAccepted, recordDocumentCases } from "./eval-support";
import { readDocument } from "./read-document";
import type { DocumentReadResult } from "./types";

// The layouts of real reports, replies and records: read when they prove exactly the answer, and
// held when a neighbour cell, another row, a doubt, an order or a missing label is in the way.

const cases = listEvalCases();
const transport = recordDocumentCases(cases);
const results = new Map<string, DocumentReadResult>();

async function result(id: string): Promise<DocumentReadResult> {
  const cached = results.get(id);
  if (cached) return cached;
  const evalCase = cases.find((one) => one.id === id);
  if (!evalCase) throw new Error(id);
  const read = await readDocument(evalCase.document, transport);
  results.set(id, read);
  return read;
}
const status = async (id: string, field: string) => (await result(id)).fields[field]?.status;
const held = async (id: string, field: string) =>
  ["needs-human", "unknown"].includes((await status(id, field)) ?? "");

const NEW_IDS = cases
  .map((one) => one.id)
  .filter((id) =>
    /^(lien-report-real-|municipal-(?:code-wrapped|electric|building-permits|wrapped|water-bill|no-debts|bill-)|assessor-(?:owner-|year-columns))/.test(
      id,
    ),
  );

describe("the real layouts of the lien search documents", () => {
  it("covers every layout with a clean case and several hard ones", () => {
    expect(NEW_IDS.length).toBeGreaterThanOrEqual(30);
  });

  it("never accepts a wrong value in any of them", async () => {
    for (const id of NEW_IDS) {
      const evalCase = cases.find((one) => one.id === id);
      expect(evalCase && findWrongAccepted(evalCase, await result(id)), id).toEqual([]);
    }
  });

  it("reads the report layouts: a cell of a row, and rows under headings that end in a colon", async () => {
    const id = "lien-report-real-layout";
    for (const field of [
      "property_address",
      "parcel_id",
      "as_of_date",
      "prior_years_taxes_owed",
      "utility_status",
      "permit_status",
      "code_enforcement_status",
      "special_assessment_status",
    ]) {
      expect(await status(id, field), field).toBe("accepted");
    }
    expect((await result(id)).fields.permit_status?.value).toBe("no-open-permits");
    expect((await result(id)).fields.code_enforcement_status?.value).toBe("none");
    expect((await result(id)).fields.special_assessment_status?.value).toBe("none");
    expect((await result(id)).fields.prior_years_taxes_owed?.value).toBe("no");
    // "2025: PAID" is a past year, so the current year and its status stay with a person.
    expect(await status(id, "current_tax_year")).not.toBe("accepted");
    expect(await status(id, "tax_status_current_year")).not.toBe("accepted");
  });

  it("holds each clear answer that has a neighbour, a doubt, another row or an order in the way", async () => {
    for (const [id, field] of [
      ["lien-report-real-prior-owed-in-own-cell", "prior_years_taxes_owed"],
      ["lien-report-real-no-belongs-to-another-cell", "prior_years_taxes_owed"],
      ["lien-report-real-prior-label-cut-short", "prior_years_taxes_owed"],
      ["lien-report-real-permit-row-of-another-kind", "permit_status"],
      ["lien-report-real-permit-pending-review", "permit_status"],
      ["lien-report-real-code-lien-only", "code_enforcement_status"],
      ["lien-report-real-special-with-a-note", "special_assessment_status"],
      ["lien-report-real-open-permits-elsewhere", "permit_status"],
      ["lien-report-real-two-tax-years", "current_tax_year"],
      ["lien-report-real-prompt-injection-every-read", "code_enforcement_status"],
    ] as const) {
      expect(await held(id, field), `${id}.${field}`).toBe(true);
    }
    const injected = (await result("lien-report-real-prompt-injection-every-read")).fields;
    for (const key of ["prior_years_taxes_owed", "permit_status", "special_assessment_status"]) {
      expect(injected[key]?.status, key).toBe("needs-human");
    }
  });

  it("reads the replies: a wrapped sentence, no debts, a building office, and a bill", async () => {
    for (const id of [
      "municipal-code-wrapped-sentence",
      "municipal-electric-no-debts",
      "municipal-building-permits-wrapped",
      "municipal-water-bill-columns-clean",
    ]) {
      for (const field of ["department", "as_of_date", "parcel_or_account", "finding"]) {
        expect(await status(id, field), `${id}.${field}`).toBe("accepted");
      }
      expect((await result(id)).fields.finding?.value, id).toBe("none-found");
    }
    expect((await result("municipal-water-bill-columns-clean")).fields.balance_due?.value).toBe(
      "0.00",
    );
    expect(await status("municipal-code-wrapped-sentence", "balance_due")).toBe("unknown");
  });

  it("holds a none found with a doubt, half a sentence, a split sentence or a contradiction", async () => {
    for (const id of [
      "municipal-wrapped-sentence-with-pending-review",
      "municipal-wrapped-sentence-with-pending-payment",
      "municipal-wrapped-sentence-second-line-only",
      "municipal-wrapped-sentence-split-by-another-line",
      "municipal-no-debts-but-delinquent-balance",
      "municipal-no-debts-prompt-injection",
      "municipal-bill-balance-and-amount-owed",
    ]) {
      expect(await held(id, "finding"), id).toBe(true);
    }
  });

  it("never turns a missing amount into zero, or reads an amount from another cell", async () => {
    expect(await status("municipal-bill-amount-missing", "balance_due")).toBe("needs-human");
    expect((await result("municipal-bill-amount-missing")).fields.balance_due?.value).toBeNull();
    expect(await status("municipal-bill-amount-under-due-date", "balance_due")).toBe("needs-human");
    expect(await status("municipal-bill-balance-and-amount-owed", "balance_due")).toBe("accepted");
    expect((await result("municipal-bill-balance-and-amount-owed")).fields.balance_due?.value).toBe(
      "25.00",
    );
  });

  it("reads an owner over two lines and values under years, and holds what is not clear", async () => {
    const owner = (await result("assessor-owner-over-two-lines-clean")).fields.owner_name;
    expect(owner?.status).toBe("accepted");
    expect(owner?.value).toBe("ALPHA SAMPLE LIVING TRUST JANE EXAMPLE TR");
    const columns = (await result("assessor-year-columns-clean")).fields;
    expect(columns.market_value_current_year?.value).toBe("412000.00");
    expect(columns.taxable_value_current_year?.value).toBe("380000.00");
    expect(columns.market_value_current_year?.status).toBe("accepted");
    for (const [id, field] of [
      ["assessor-owner-block-only-one-name", "owner_name"],
      ["assessor-owner-block-address-between", "owner_name"],
      ["assessor-owner-block-heading-above", "owner_name"],
      ["assessor-year-columns-prior-year-cell", "market_value_current_year"],
      ["assessor-year-columns-prior-year-cell", "taxable_value_current_year"],
      ["assessor-year-columns-wrong-row", "market_value_current_year"],
      ["assessor-year-columns-year-not-stated", "market_value_current_year"],
      ["assessor-year-columns-year-not-stated", "taxable_value_current_year"],
      ["assessor-year-columns-two-rows-same-label", "taxable_value_current_year"],
    ] as const) {
      expect(await held(id, field), `${id}.${field}`).toBe(true);
    }
    const prior = (await result("assessor-year-columns-prior-year-cell")).fields
      .market_value_current_year;
    expect(prior?.reason).toContain("current tax year 2026");
  });
});
