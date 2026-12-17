import type { FileFixture, TenantFixture } from "./types";

export const TENANT: TenantFixture = { id: "tenant-maple-title", name: "Maple Title" };

export const FILES: FileFixture[] = [
  {
    id: "file-123-maple",
    tenantId: TENANT.id,
    propertyAddress: "123 Maple St",
    parties: ["J. Rivera", "P. Okafor"],
    lender: "Harbor Mortgage",
    loanNumber: "HM-0048213",
    orderNumber: "MT-26-0101",
    closingDate: "2026-12-22",
    notes:
      "Payoff letter is $1,900.18 above the estimate and expires a day before closing. A wire change arrives by email.",
  },
  {
    id: "file-48-oak",
    tenantId: TENANT.id,
    propertyAddress: "48 Oak Ave",
    parties: ["M. Patel"],
    lender: "Summit Bank",
    loanNumber: "SB-7730061",
    orderNumber: "MT-26-0102",
    closingDate: "2026-12-23",
    notes: "Recording fees are $6.00 over the 10% limit, so a credit is needed.",
  },
  {
    id: "file-77-elm",
    tenantId: TENANT.id,
    propertyAddress: "77 Elm St",
    parties: ["T. Nakamura"],
    lender: "Cedar Credit Union",
    loanNumber: "CCU-5521904",
    orderNumber: "MT-26-0103",
    closingDate: "2026-12-30",
    notes: "Payoff letter shows a per diem that does not match its own interest rate.",
  },
  {
    id: "file-310-birch",
    tenantId: TENANT.id,
    propertyAddress: "310 Birch Ln",
    parties: ["Alex Chen"],
    lender: null,
    loanNumber: null,
    orderNumber: "MT-26-0104",
    closingDate: "2027-01-08",
    notes: "The messy demo file. The contract has an ambiguous closing date.",
  },
  {
    id: "file-9-cedar",
    tenantId: TENANT.id,
    propertyAddress: "9 Cedar Ct",
    parties: ["L. Haddad", "R. Haddad"],
    lender: "Lakeside Federal",
    loanNumber: "LF-3309175",
    orderNumber: "MT-26-0105",
    closingDate: "2027-01-15",
    notes: "Payoff letter has a smudged digit in the routing number.",
  },
];
