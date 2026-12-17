import type { DemoDocument, DemoFile, Labelled, Requirement } from "./types";

const BASE_CHECKLIST = [
  "File confirmed",
  "Title commitment",
  "Payoff letter",
  "HOA package",
  "Seller affidavit",
  "Lender Closing Disclosure",
] as const;

/** A checklist where the first `done` items are finished and the next one is open. */
export function checklistAt(done: number, waitingNote: string): Requirement[] {
  return BASE_CHECKLIST.map((label, index): Requirement => {
    const id = `r${index + 1}`;
    if (index < done) return { id, label, state: "done" };
    if (index === done) return { id, label, state: "waiting", note: waitingNote };
    return { id, label, state: "waiting" };
  });
}

type ExtraSpec = {
  id: string;
  address: string;
  buyer: string;
  seller: string;
  lender: string;
  closesOn: string;
  stageIndex: number;
  status: Labelled;
  closing: Labelled;
  ownerId: string;
  statusToken: string;
  done: number;
  waitingNote: string;
  clientDetail: string;
};

function document(name: string, from: string, pages: number, receivedOn: string): DemoDocument {
  return {
    id: name.toLowerCase().replaceAll(" ", "-"),
    name,
    from,
    pages,
    receivedOn,
    status: { tone: "clear", label: "Read" },
  };
}

function extra(spec: ExtraSpec): DemoFile {
  return {
    id: spec.id,
    address: spec.address,
    buyer: spec.buyer,
    seller: spec.seller,
    lender: spec.lender,
    closesOn: spec.closesOn,
    stageIndex: spec.stageIndex,
    status: spec.status,
    closing: spec.closing,
    ownerId: spec.ownerId,
    statusToken: spec.statusToken,
    requirements: checklistAt(spec.done, spec.waitingNote),
    documents: [
      document("Purchase agreement", "Buyer's agent", 12, "2026-12-08"),
      document("Title commitment", "Maple Title", 8, "2026-12-12"),
    ],
    activity: [
      {
        id: "a1",
        at: "2026-12-16T09:10",
        actor: "assistant",
        text: "Matched 2 new emails to this file.",
      },
    ],
    client: {
      status: spec.status.tone === "clear" ? spec.status : { tone: "waiting", label: "On track" },
      nowDetail: spec.clientDetail,
      doneDetails: ["Dec 8", "Dec 12. No problems with ownership."],
      tasks: [],
      tasksDue: "",
    },
  };
}

export const EXTRA_FILES: DemoFile[] = [
  extra({
    id: "16-sycamore-rd",
    address: "16 Sycamore Rd",
    buyer: "H. Lindqvist",
    seller: "A. Romero",
    lender: "Harbor Mortgage",
    closesOn: "2026-12-28",
    stageIndex: 5,
    status: { tone: "clear", label: "Ready to sign" },
    closing: { tone: "clear", label: "Clear" },
    ownerId: "priya",
    statusToken: "sycamore-6tn3ja",
    done: 6,
    waitingNote: "",
    clientDetail: "Your documents are ready for signing.",
  }),
  extra({
    id: "21-juniper-ct",
    address: "21 Juniper Ct",
    buyer: "E. Brooks",
    seller: "D. Haas",
    lender: "Summit Bank",
    closesOn: "2027-01-12",
    stageIndex: 2,
    status: { tone: "waiting", label: "Waiting on lender" },
    closing: { tone: "waiting", label: "On track" },
    ownerId: "sam",
    statusToken: "juniper-8vd5cq",
    done: 2,
    waitingNote: "Requested Dec 15",
    clientDetail: "We are waiting on your lender. You do not need to do anything.",
  }),
  extra({
    id: "508-lakeview-dr",
    address: "508 Lakeview Dr",
    buyer: "N. Fischer",
    seller: "The Okonkwo Trust",
    lender: "Cash",
    closesOn: "2027-01-15",
    stageIndex: 1,
    status: { tone: "waiting", label: "Building checklist" },
    closing: { tone: "waiting", label: "On track" },
    ownerId: "dana",
    statusToken: "lakeview-1ye7mb",
    done: 1,
    waitingNote: "Requested Dec 16",
    clientDetail: "We are gathering what we need to start your title search.",
  }),
  {
    ...extra({
      id: "62-pine-hollow",
      address: "62 Pine Hollow",
      buyer: "C. Dubois",
      seller: "G. Ferreira",
      lender: "Harbor Mortgage",
      closesOn: "2026-12-15",
      stageIndex: 7,
      status: { tone: "clear", label: "Closed" },
      closing: { tone: "clear", label: "Closed" },
      ownerId: "priya",
      statusToken: "pine-4gk8wx",
      done: 6,
      waitingNote: "",
      clientDetail: "Your closing is complete. Thank you.",
    }),
  },
];
