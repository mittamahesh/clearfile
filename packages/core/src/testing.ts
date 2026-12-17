import { type Context, createContext } from "./context";
import { testDeps } from "./deps";
import { createMemoryStore } from "./memory-store";
import type { Document, TitleFile, User } from "./schemas";

/** Small builders for tests. Synthetic names and addresses only. */
export const TENANT_A = "tenant-a";
export const TENANT_B = "tenant-b";

export function makeContext(): Context {
  return createContext(createMemoryStore(), testDeps());
}

export function makeUser(overrides: Partial<User> = {}): User {
  return {
    id: "user-pat",
    tenantId: TENANT_A,
    name: "Pat Processor",
    role: "processor",
    ...overrides,
  };
}

export function makeFile(overrides: Partial<TitleFile> = {}): TitleFile {
  return {
    id: "file-maple",
    tenantId: TENANT_A,
    address: "123 Maple St, Springfield",
    type: "purchase",
    state: "TX",
    statePracticeModel: "title-company",
    stage: "intake",
    parties: [
      { role: "buyer", name: "Bea Buyer" },
      { role: "seller", name: "Sam Seller" },
      { role: "lender", name: "Example Mortgage Co", phone: "555-010-2000" },
      { role: "payoffLender", name: "First Bank", phone: "555-010-3000" },
    ],
    closingDate: "2026-03-20",
    stageHistory: [],
    ...overrides,
  };
}

export function makeDocument(overrides: Partial<Document> = {}): Document {
  return {
    id: "doc-1",
    tenantId: TENANT_A,
    fileId: "file-maple",
    kind: "payoff-letter",
    pages: [["Payoff amount: $201,900.18", "Good through 03/19/2026"], ["Wire to First Bank"]],
    ...overrides,
  };
}
