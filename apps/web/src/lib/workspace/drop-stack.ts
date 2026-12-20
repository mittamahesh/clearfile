import type { StackDoc } from "./test-pdf";

// A made-up stack of five documents for the drop tests. Every name, address and number is invented.

const line = (text: string, page = 1) => ({ quote: text, page });
const ans = (value: string | null, text: string, page = 1) => ({ value, ...line(text, page) });

export const CONTRACT_LINES = [
  "Synthetic purchase contract, made up for tests",
  "Property address: 14 Example Lane, Round Rock, TX 78664",
  "Buyer: Priya Natarajan",
  "Seller: Marguerite Oyelaran",
  "Purchase price: $389,500.00",
  "Earnest money deposit: $5,000.00",
  "Contract date: December 8, 2026",
  "Closing date: January 29, 2027",
];
export const PAYOFF_LINES = [
  "Synthetic payoff letter, made up for tests",
  "Loan number: EX-0001",
  "Total payoff amount: $212,400.18",
  "Per diem interest: $38.42",
  "This payoff is good through December 21, 2026.",
  "Pay to: Example Mortgage Servicing",
  "ABA routing number: 135792461",
  "Account ending: 9082",
];
export const HOA_LINES = [
  "Synthetic HOA statement, made up for tests",
  "Regular monthly assessment: $54.19",
  "Total balance due: $108.38",
  "Pay to: Example Ridge Homeowners Association",
];
export const MENU_LINES = ["Synthetic cafe menu, made up for tests", "Soup of the day: tomato"];

export const STACK: StackDoc[] = [
  {
    marker: CONTRACT_LINES[0] ?? "",
    kind: "purchase-contract",
    fields: {
      property_address: ans("14 Example Lane, Round Rock, TX 78664", CONTRACT_LINES[1] ?? ""),
      buyer_name: ans("Priya Natarajan", CONTRACT_LINES[2] ?? ""),
      seller_name: ans("Marguerite Oyelaran", CONTRACT_LINES[3] ?? ""),
      purchase_price: ans("389500.00", CONTRACT_LINES[4] ?? ""),
      earnest_money: ans("5000.00", CONTRACT_LINES[5] ?? ""),
      contract_date: ans("2026-12-08", CONTRACT_LINES[6] ?? ""),
      closing_date: ans("2027-01-29", CONTRACT_LINES[7] ?? ""),
    },
  },
  {
    marker: PAYOFF_LINES[0] ?? "",
    kind: "payoff-letter",
    fields: {
      payoff_amount: ans("212400.18", PAYOFF_LINES[2] ?? ""),
      per_diem: ans("38.42", PAYOFF_LINES[3] ?? ""),
      good_through_date: ans("2026-12-21", PAYOFF_LINES[4] ?? ""),
      payee_name: ans("Example Mortgage Servicing", PAYOFF_LINES[5] ?? ""),
      routing_number: ans("135792461", PAYOFF_LINES[6] ?? ""),
      account_last_four: ans("9082", PAYOFF_LINES[7] ?? ""),
      loan_number: ans("EX-0001", PAYOFF_LINES[1] ?? ""),
    },
  },
  {
    marker: HOA_LINES[0] ?? "",
    kind: "hoa-statement",
    fields: {
      monthly_dues: ans("54.19", HOA_LINES[1] ?? ""),
      assessment_frequency: ans("monthly", HOA_LINES[1] ?? ""),
      balance_due: ans("108.38", HOA_LINES[2] ?? ""),
      payee_name: ans("Example Ridge Homeowners Association", HOA_LINES[3] ?? ""),
    },
  },
  {
    marker: "Synthetic county tax bill, made up for tests",
    kind: "tax-bill",
    fields: {
      tax_amount: ans("1234.00", "Total tax due: $1,234.00"),
      due_date: ans("2027-03-15", "Due date: March 15, 2027"),
      parcel_number: ans("TEST-0001-0002", "Parcel number: TEST-0001-0002"),
    },
  },
];
