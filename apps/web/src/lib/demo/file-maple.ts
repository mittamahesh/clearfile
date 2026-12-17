import type { DemoFile } from "./types";

/** The featured file: a payoff that does not match, a silent HOA and a held wire. */
export const MAPLE: DemoFile = {
  id: "123-maple-st",
  address: "123 Maple St",
  buyer: "J. Rivera",
  seller: "P. Okafor",
  lender: "Harbor Mortgage",
  closesOn: "2026-12-22",
  stageIndex: 3,
  status: { tone: "review", label: "Needs review" },
  closing: { tone: "held", label: "Blocked" },
  ownerId: "dana",
  statusToken: "maple-7kq2xv",
  requirements: [
    { id: "r1", label: "File confirmed", state: "done" },
    { id: "r2", label: "Tax certificate", state: "done" },
    {
      id: "r3",
      label: "Payoff, First Bank",
      state: "review",
      note: "Amount does not match the estimate",
    },
    {
      id: "r4",
      label: "HOA package",
      state: "waiting",
      note: "Asked Dec 12. Day 5 with no reply.",
      action: "Send follow-up",
    },
    { id: "r5", label: "Seller affidavit", state: "waiting", note: "With the seller" },
    {
      id: "r6",
      label: "Lender Closing Disclosure",
      state: "received",
      note: "Ready to reconcile",
    },
  ],
  documents: [
    {
      id: "d1",
      name: "Purchase agreement",
      from: "Buyer's agent",
      pages: 14,
      receivedOn: "2026-12-04",
      status: { tone: "clear", label: "Read" },
    },
    {
      id: "d2",
      name: "Tax certificate",
      from: "County tax office",
      pages: 1,
      receivedOn: "2026-12-09",
      status: { tone: "clear", label: "Read" },
    },
    {
      id: "d3",
      name: "Payoff letter",
      from: "First Bank",
      pages: 3,
      receivedOn: "2026-12-17",
      status: { tone: "review", label: "Needs review" },
    },
    {
      id: "d4",
      name: "Lender Closing Disclosure",
      from: "Harbor Mortgage",
      pages: 5,
      receivedOn: "2026-12-16",
      status: { tone: "waiting", label: "Ready to reconcile" },
    },
    {
      id: "d5",
      name: "Email about new wire instructions",
      from: "Sender not verified",
      pages: 1,
      receivedOn: "2026-12-17",
      status: { tone: "held", label: "Held" },
    },
  ],
  activity: [
    {
      id: "a1",
      at: "2026-12-17T06:12",
      actor: "assistant",
      text: "The assistant held a wire change and sent it to the money gate.",
    },
    {
      id: "a2",
      at: "2026-12-17T06:03",
      actor: "assistant",
      text: "The payoff letter arrived and was read. 3 of 3 reads agreed.",
    },
    {
      id: "a3",
      at: "2026-12-16T15:20",
      actor: "Dana Kim",
      text: "Approved and sent the payoff request to First Bank.",
    },
    {
      id: "a4",
      at: "2026-12-12T09:45",
      actor: "Dana Kim",
      text: "Approved and sent the HOA request.",
    },
  ],
  review: {
    title: "Payoff letter",
    source: "First Bank",
    pages: 3,
    totalCents: 21_240_018,
    estimateCents: 21_050_000,
    goodThrough: "2026-12-21",
    fields: [
      {
        label: "Total payoff",
        value: "$212,400.18",
        detail:
          'Page 2: "Total amount due through 12/21: $212,400.18". The estimate in the file is $210,500.00.',
        reads: { agree: 3, of: 3 },
      },
      {
        label: "Per diem",
        value: "$38.42",
        detail: "Page 2. Used to extend the amount to the closing date.",
      },
      {
        label: "Good through",
        value: "Dec 21",
        detail: "Closing is Dec 22. Worked out by the app, not by the AI.",
        emphasis: "review",
      },
      {
        label: "Routing number",
        value: "•••••0021",
        detail:
          "Page 3. Nine digits and the check digit is valid. It is not used until you verify it by phone.",
      },
    ],
    actions: {
      primary: "Accept $212,400.18",
      others: ["Ask lender for an update", "Edit a field"],
    },
  },
  client: {
    status: { tone: "review", label: "Almost there" },
    nowDetail:
      "We are waiting on a few items from the seller's side. You do not need to do anything for these.",
    doneDetails: ["Dec 4", "Dec 10. No problems with ownership."],
    tasksDue: "Two things, both before Monday.",
    tasks: [
      {
        id: "t1",
        title: "Upload a photo of your ID",
        detail: "Needed so we can prepare your signing.",
        action: "Upload ID",
      },
      {
        id: "t2",
        title: "Choose a signing time",
        detail: "Tuesday at 10:00 am or 2:00 pm.",
        action: "Pick a time",
      },
    ],
  },
};
