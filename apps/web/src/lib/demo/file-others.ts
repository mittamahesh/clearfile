import type { DemoFile } from "./types";

const NONE = { tasks: [], tasksDue: "" } as const;

export const OAK: DemoFile = {
  id: "48-oak-ave",
  address: "48 Oak Ave",
  buyer: "M. Patel",
  seller: "S. Brandt",
  lender: "Summit Bank",
  closesOn: "2026-12-23",
  stageIndex: 4,
  status: { tone: "review", label: "Over limit" },
  closing: { tone: "review", label: "At risk" },
  ownerId: "priya",
  statusToken: "oak-3mw9ht",
  requirements: [
    { id: "r1", label: "File confirmed", state: "done" },
    { id: "r2", label: "Title commitment", state: "done" },
    { id: "r3", label: "Payoff letter", state: "done", note: "Good through Dec 28" },
    {
      id: "r4",
      label: "Seller settlement statement",
      state: "received",
      note: "Ready to reconcile",
    },
    {
      id: "r5",
      label: "Recording fees",
      state: "review",
      note: "$6.00 over the 10% limit. A credit is needed.",
    },
    { id: "r6", label: "Lender Closing Disclosure", state: "received", note: "Ready to reconcile" },
  ],
  documents: [
    {
      id: "d1",
      name: "Lender Closing Disclosure",
      from: "Summit Bank",
      pages: 5,
      receivedOn: "2026-12-15",
      status: { tone: "review", label: "Fees over limit" },
    },
    {
      id: "d2",
      name: "Payoff letter",
      from: "Lakeside Credit Union",
      pages: 2,
      receivedOn: "2026-12-11",
      status: { tone: "clear", label: "Read" },
    },
    {
      id: "d3",
      name: "Title commitment",
      from: "Maple Title",
      pages: 9,
      receivedOn: "2026-12-08",
      status: { tone: "clear", label: "Read" },
    },
  ],
  activity: [
    {
      id: "a1",
      at: "2026-12-17T07:15",
      actor: "assistant",
      text: "Compared the Closing Disclosure to the settlement statement. Recording fees are over the limit.",
    },
    {
      id: "a2",
      at: "2026-12-15T11:02",
      actor: "Priya Nair",
      text: "Asked the lender to confirm the recording fees.",
    },
  ],
  client: {
    status: { tone: "review", label: "Almost there" },
    nowDetail: "We are checking the final numbers with your lender. Nothing is needed from you.",
    doneDetails: ["Dec 2", "Dec 8. No problems with ownership."],
    ...NONE,
  },
};

export const ELM: DemoFile = {
  id: "77-elm-st",
  address: "77 Elm St",
  buyer: "R. Alvarez",
  seller: "K. Whitfield",
  lender: "Harbor Mortgage",
  closesOn: "2026-12-30",
  stageIndex: 3,
  status: { tone: "waiting", label: "Waiting on HOA" },
  closing: { tone: "waiting", label: "On track" },
  ownerId: "sam",
  statusToken: "elm-5bd8rn",
  requirements: [
    { id: "r1", label: "File confirmed", state: "done" },
    { id: "r2", label: "Title commitment", state: "done" },
    {
      id: "r3",
      label: "HOA package",
      state: "waiting",
      note: "Asked Dec 12. Day 5 with no reply. A follow-up is drafted.",
      action: "Review follow-up",
    },
    { id: "r4", label: "Payoff letter", state: "waiting", note: "Requested Dec 14" },
    { id: "r5", label: "Seller affidavit", state: "waiting", note: "With the seller" },
  ],
  documents: [
    {
      id: "d1",
      name: "Purchase agreement",
      from: "Buyer's agent",
      pages: 12,
      receivedOn: "2026-12-10",
      status: { tone: "clear", label: "Read" },
    },
    {
      id: "d2",
      name: "Title commitment",
      from: "Maple Title",
      pages: 8,
      receivedOn: "2026-12-14",
      status: { tone: "clear", label: "Read" },
    },
  ],
  activity: [
    {
      id: "a1",
      at: "2026-12-17T06:40",
      actor: "assistant",
      text: "Drafted a follow-up to the HOA. It is waiting for your approval.",
    },
    {
      id: "a2",
      at: "2026-12-12T10:05",
      actor: "Sam Ortiz",
      text: "Approved and sent the HOA request.",
    },
  ],
  client: {
    status: { tone: "waiting", label: "On track" },
    nowDetail: "We are waiting on the homeowners association. You do not need to do anything.",
    doneDetails: ["Dec 10", "Dec 14. No problems with ownership."],
    ...NONE,
  },
};

export const CEDAR: DemoFile = {
  id: "9-cedar-ct",
  address: "9 Cedar Ct",
  buyer: "L. Nguyen",
  seller: "T. Moreau",
  lender: "Cash",
  closesOn: "2026-12-29",
  stageIndex: 5,
  status: { tone: "clear", label: "Clear to close" },
  closing: { tone: "clear", label: "Clear" },
  ownerId: "dana",
  statusToken: "cedar-9hc4yp",
  requirements: [
    { id: "r1", label: "File confirmed", state: "done" },
    { id: "r2", label: "Title commitment", state: "done" },
    { id: "r3", label: "Seller affidavit", state: "done" },
    { id: "r4", label: "Settlement statement", state: "done" },
    { id: "r5", label: "Signing scheduled", state: "done", note: "Tue, Dec 29 at 10:00 am" },
  ],
  documents: [
    {
      id: "d1",
      name: "Settlement statement",
      from: "Maple Title",
      pages: 2,
      receivedOn: "2026-12-16",
      status: { tone: "clear", label: "Approved" },
    },
  ],
  activity: [
    {
      id: "a1",
      at: "2026-12-16T16:30",
      actor: "Dana Kim",
      text: "Approved the settlement statement.",
    },
  ],
  client: {
    status: { tone: "clear", label: "Ready to sign" },
    nowDetail: "Your documents are ready for signing.",
    doneDetails: ["Dec 1", "Dec 7. No problems with ownership."],
    ...NONE,
  },
};

export const BIRCH: DemoFile = {
  id: "310-birch-ln",
  address: "310 Birch Ln",
  buyer: "Alex Chen",
  seller: "Maria Ortega",
  lender: "Harbor Mortgage",
  closesOn: "2027-01-08",
  stageIndex: 0,
  status: { tone: "waiting", label: "New file" },
  closing: { tone: "waiting", label: "On track" },
  ownerId: "dana",
  statusToken: "birch-2fz6ks",
  requirements: [],
  documents: [
    {
      id: "d1",
      name: "Purchase agreement",
      from: "Alex Chen",
      pages: 14,
      receivedOn: "2026-12-17",
      status: { tone: "review", label: "Confirm details" },
    },
  ],
  activity: [
    {
      id: "a1",
      at: "2026-12-17T06:42",
      actor: "assistant",
      text: "Read the contract. One detail needs your choice.",
    },
  ],
  client: {
    status: { tone: "waiting", label: "Just getting started" },
    nowDetail: "We have your contract and are setting up your file.",
    doneDetails: ["Dec 17", ""],
    ...NONE,
  },
};
