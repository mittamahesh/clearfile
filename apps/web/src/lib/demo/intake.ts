import type { IntakeResult } from "./types";

/** What the assistant "found" in the sample contract. Real reads replace this later. */
export const SAMPLE_INTAKE: IntakeResult = {
  address: "310 Birch Ln",
  document: "Purchase agreement",
  pages: 14,
  requirementsCount: 9,
  highlights: [
    {
      id: "h1",
      field: "Buyer, seller, property",
      text: "Buyer: Alex Chen. Seller: Maria Ortega. Property: 310 Birch Ln.",
    },
    {
      id: "h2",
      field: "Price, earnest money",
      text: "Purchase price: $485,000.00. Earnest money: $10,000.00.",
    },
    { id: "h3", field: "Closing date", text: "Closing on or before January 8, 2027." },
  ],
  fields: [
    { label: "Property", value: "310 Birch Ln", detail: "Page 1", reads: { agree: 3, of: 3 } },
    { label: "Buyer", value: "Alex Chen", detail: "Page 1", reads: { agree: 3, of: 3 } },
    { label: "Seller", value: "Maria Ortega", detail: "Page 1", reads: { agree: 3, of: 3 } },
    { label: "Price", value: "$485,000.00", detail: "Page 1", reads: { agree: 3, of: 3 } },
    {
      label: "Closing date",
      value: "Fri, Jan 8, 2027",
      detail: "Page 1",
      reads: { agree: 3, of: 3 },
    },
    {
      label: "Loan",
      value: "Conventional, $388,000",
      detail: "Page 3 · Harbor Mortgage",
      reads: { agree: 3, of: 3 },
    },
    { label: "Earnest money", value: "$10,000.00", detail: "Page 1", reads: { agree: 3, of: 3 } },
    {
      label: "HOA",
      value: "Birchwood HOA, or none",
      detail: "Page 9 · two reads say yes, one says no. Choose one.",
      reads: { agree: 2, of: 3 },
      choices: ["Yes, Birchwood HOA", "No HOA"],
    },
  ],
};
