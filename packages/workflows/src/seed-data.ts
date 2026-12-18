import type { Party, Stage } from "@clearfile/core";
import type { FeeLine, OutstandingItem } from "@clearfile/rules";
import type { Contact, ContactKey, FileFacts } from "./state";

/** The demo "today". Fixture emails arrived on the 14th to the 16th. */
export const DEMO_NOW = "2026-12-17T09:00:00.000Z";

export const USER_IDS = {
  processor: "user-pat",
  closer: "user-cleo",
  manager: "user-max",
  client: "user-client-maple",
} as const;

export interface SeedParty {
  role: Party["role"];
  name: string;
  phone?: string;
}

export interface FileSeed {
  fileId: string;
  stage: Stage;
  parties: SeedParty[];
  facts: FileFacts;
  contacts: Partial<Record<ContactKey, Contact>>;
  /** Contract and commitment already in hand (and so already satisfied). */
  haveContractAndCommitment: boolean;
}

const manager: Contact = { name: "Max Manager", email: "max@maple-title.example.com" };
const plant: Contact = { name: "Maple Title Plant Desk", email: "plant@maple-title.example.com" };
const lender: Contact = {
  name: "Example Mortgage Closing Desk",
  email: "closing@example-mortgage.example.com",
};

const zeroAndPrepaids: FeeLine[] = [
  {
    id: "origination",
    label: "Lender origination fee",
    bucket: "zero",
    estimatedCents: 125_000,
    finalCents: 125_000,
  },
  {
    id: "appraisal",
    label: "Appraisal fee",
    bucket: "zero",
    estimatedCents: 55_000,
    finalCents: 55_000,
  },
  {
    id: "prepaid-interest",
    label: "Prepaid interest",
    bucket: "unlimited",
    estimatedCents: 41_000,
    finalCents: 42_500,
  },
];

/** Every file starts with the buyer owning the closing day, tax year 2026 and no credits or sign-off. */
const baseFacts = () => ({
  closingDayOwner: "buyer" as const,
  taxYear: 2026,
  credits: [],
  settlementSignoff: null,
});

export const FILE_SEEDS: FileSeed[] = [
  {
    fileId: "file-123-maple",
    stage: "chasing",
    haveContractAndCommitment: true,
    parties: [
      { role: "buyer", name: "J. Rivera" },
      { role: "seller", name: "P. Okafor" },
      { role: "payoffLender", name: "Harbor Mortgage Servicing", phone: "555-010-0142" },
    ],
    facts: {
      ...baseFacts(),
      loanNumber: "HM-0048213",
      orderNumber: "MT-26-0101",
      lenderName: "Harbor Mortgage",
      payoffEstimateCents: 21_050_000,
      loanPrincipalCents: 20_900_000,
      rateThousandthsPercent: 6710,
      feeLines: [],
      cdReceivedOn: "2026-12-16",
    },
    contacts: {
      hoa: { name: "Maple Court HOA Manager", email: "hoa@maplecourt-hoa.example.com" },
      payoffLender: {
        name: "Harbor Mortgage Payoff Desk",
        email: "payoffs@harbor-mortgage.example.com",
      },
      lender,
      titlePlant: plant,
      agent: { name: "Dana Reyes", email: "dana@realty.example.com" },
      buyer: { name: "J. Rivera", email: "rivera@buyer.example.com" },
      manager,
    },
  },
  {
    fileId: "file-48-oak",
    stage: "settlement",
    haveContractAndCommitment: true,
    parties: [
      { role: "buyer", name: "M. Patel" },
      { role: "seller", name: "Willa Fenwick" },
    ],
    facts: {
      ...baseFacts(),
      loanNumber: "SB-7730061",
      orderNumber: "MT-26-0102",
      lenderName: "Summit Bank",
      payoffEstimateCents: null,
      loanPrincipalCents: null,
      rateThousandthsPercent: null,
      feeLines: zeroAndPrepaids,
      cdReceivedOn: "2026-12-16",
    },
    contacts: {
      hoa: { name: "Oak Ridge HOA Manager", email: "manager@oakridge-hoa.example.com" },
      lender,
      titlePlant: plant,
      agent: { name: "Pat Lee", email: "pat@vendor.example.com" },
      buyer: { name: "M. Patel", email: "patel@buyer.example.com" },
      manager,
    },
  },
  {
    fileId: "file-77-elm",
    stage: "chasing",
    haveContractAndCommitment: true,
    parties: [
      { role: "buyer", name: "T. Nakamura" },
      { role: "seller", name: "Orrin Vandermeer" },
      { role: "payoffLender", name: "Cedar Credit Union", phone: "555-010-0144" },
    ],
    facts: {
      ...baseFacts(),
      loanNumber: "CCU-5521904",
      orderNumber: "MT-26-0103",
      lenderName: "Cedar Credit Union",
      payoffEstimateCents: 18_700_000,
      loanPrincipalCents: 18_400_000,
      rateThousandthsPercent: 6710,
      feeLines: [],
      cdReceivedOn: null,
    },
    contacts: {
      hoa: { name: "Elm Street HOA Manager", email: "hoa@elmstreet-hoa.example.com" },
      payoffLender: { name: "Cedar Credit Union Payoffs", email: "payoffs@cedar-cu.example.com" },
      lender,
      titlePlant: plant,
      agent: { name: "Dana Reyes", email: "dana@realty.example.com" },
      buyer: { name: "T. Nakamura", email: "nakamura@buyer.example.com" },
      manager,
    },
  },
  {
    fileId: "file-310-birch",
    stage: "intake",
    haveContractAndCommitment: false,
    parties: [
      { role: "buyer", name: "Alex Chen" },
      { role: "seller", name: "Greta Holloway" },
    ],
    facts: {
      ...baseFacts(),
      loanNumber: null,
      orderNumber: "MT-26-0104",
      lenderName: null,
      payoffEstimateCents: null,
      loanPrincipalCents: null,
      rateThousandthsPercent: null,
      feeLines: [],
      cdReceivedOn: null,
    },
    contacts: {
      hoa: { name: "Birch Lane HOA Manager", email: "hoa@birchlane-hoa.example.com" },
      titlePlant: plant,
      agent: { name: "Dana Reyes", email: "dana@realty.example.com" },
      buyer: { name: "Alex Chen", email: "chen@buyer.example.com" },
      manager,
    },
  },
  {
    fileId: "file-9-cedar",
    stage: "requirements",
    haveContractAndCommitment: true,
    parties: [
      { role: "buyer", name: "L. Haddad" },
      { role: "buyer", name: "R. Haddad" },
      { role: "seller", name: "Ines Calloway" },
      { role: "payoffLender", name: "Lakeside Federal", phone: "555-010-0145" },
    ],
    facts: {
      ...baseFacts(),
      loanNumber: "LF-3309175",
      orderNumber: "MT-26-0105",
      lenderName: "Lakeside Federal",
      payoffEstimateCents: 30_550_000,
      loanPrincipalCents: 30_150_000,
      rateThousandthsPercent: 5980,
      feeLines: [],
      cdReceivedOn: null,
    },
    contacts: {
      hoa: { name: "Cedar Court HOA Manager", email: "hoa@cedarcourt-hoa.example.com" },
      payoffLender: { name: "Lakeside Federal Payoffs", email: "payoffs@lakeside-fed.example.com" },
      lender,
      titlePlant: plant,
      agent: { name: "Dana Reyes", email: "dana@realty.example.com" },
      buyer: { name: "L. Haddad", email: "haddad@buyer.example.com" },
      manager,
    },
  },
];

/** Money held in trust for each file. The bank, the books and these ledgers all agree. */
export const TRUST_SEED = {
  bankBalanceCents: 80_300_000,
  bookBalanceCents: 80_800_000,
  outstandingItems: [
    { id: "deposit-1216", kind: "deposit-in-transit", cents: 500_000 },
  ] as OutstandingItem[],
  clientBalancesCents: {
    "file-123-maple": 21_500_000,
    "file-48-oak": 8_800_000,
    "file-77-elm": 19_500_000,
    "file-310-birch": 0,
    "file-9-cedar": 31_000_000,
  },
};

/** The wire instructions a person verified by phone on the 14th, before the change email. */
export const MAPLE_VERIFIED = {
  payeeName: "Harbor Mortgage Servicing",
  routingNumber: "135792461",
  accountNumber: "****9082",
  verifiedAt: "2026-12-14T16:00:00.000Z",
};
