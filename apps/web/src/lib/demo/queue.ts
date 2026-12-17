import type { OvernightEvent, QueueItem } from "./types";

/** Unsorted on purpose: the app ranks them. */
export const QUEUE_ITEMS: readonly QueueItem[] = [
  {
    id: "q-birch",
    fileId: "310-birch-ln",
    reason: "new-file",
    summary: "Contract from Alex Chen was read. Confirm the details.",
    dueAt: "2026-12-17T17:00",
    ownerId: "dana",
    href: "/files/new",
    actionLabel: "Confirm",
  },
  {
    id: "q-oak",
    fileId: "48-oak-ave",
    reason: "over-limit",
    summary: "Recording fees are $6.00 over the 10% limit. A credit is needed.",
    dueAt: "2026-12-18T12:00",
    ownerId: "priya",
    href: "/files/48-oak-ave/settlement",
    actionLabel: "Review",
  },
  {
    id: "q-elm",
    fileId: "77-elm-st",
    reason: "approve",
    summary: "The HOA hasn't replied in 5 days. A follow-up is drafted.",
    dueAt: "2026-12-17T15:00",
    ownerId: "sam",
    href: "/files/77-elm-st",
    actionLabel: "Approve",
  },
  {
    id: "q-maple-wire",
    fileId: "123-maple-st",
    reason: "held",
    summary: "Wire instructions changed by email. Call the lender to verify.",
    dueAt: "2026-12-17T12:00",
    ownerId: "dana",
    href: "/money",
    actionLabel: "Review",
  },
  {
    id: "q-maple-payoff",
    fileId: "123-maple-st",
    reason: "mismatch",
    summary: "Payoff is $1,900.18 above the estimate and expires Dec 21.",
    dueAt: "2026-12-17T12:00",
    ownerId: "dana",
    href: "/files/123-maple-st",
    actionLabel: "Review",
  },
];

export const OVERNIGHT: readonly OvernightEvent[] = [
  {
    id: "o1",
    tone: "danger",
    what: "Held a wire change",
    where: "on 123 Maple St",
    at: "2026-12-17T06:12",
  },
  {
    id: "o2",
    tone: "info",
    what: "Drafted a follow-up",
    where: "to the 77 Elm St HOA",
    at: "2026-12-17T06:40",
  },
  {
    id: "o3",
    tone: "info",
    what: "Read the contract",
    where: "for 310 Birch Ln",
    at: "2026-12-17T06:42",
  },
  {
    id: "o4",
    tone: "clear",
    what: "Matched 9 emails",
    where: "to their files",
    at: "2026-12-17T06:05",
  },
];
