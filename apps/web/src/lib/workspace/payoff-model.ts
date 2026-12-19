import { can, lastFour, type Party, type User } from "@clearfile/core";
import { checkRoutingNumber } from "@clearfile/rules";
import {
  type InstructionsState,
  money,
  partialInstructionsProblem,
  readInstructionsOf,
  readingOf,
  shortDate,
  type WorkflowContext,
} from "@clearfile/workflows";
import { fileSlug } from "../file-resolve";
import { actorName } from "./team";

/**
 * What the "Payoff and payment details" section of a file shows. Account and routing numbers are
 * only ever their last four digits: the whole account number is never kept (see
 * packages/workflows/src/payoff-instructions.ts), and a routing number is masked here as it is on
 * the money screen.
 */

export type InstructionsTone = "review" | "held" | "clear";

export type PayoffSectionModel = {
  fileId: string;
  slug: string;
  /** May this person enter or change these details? The server checks it again on every save. */
  mayEnter: boolean;
  lender: { name: string; phone: string | null; entry: string } | null;
  amount: { display: string; entry: string | null };
  instructions: {
    label: string;
    tone: InstructionsTone;
    detail: string;
    rows: { label: string; value: string }[];
    entry: string | null;
    /** Set when only the last four digits are known: a person must type the whole number to verify. */
    partial: string | null;
  } | null;
  read: {
    rows: { label: string; value: string; quote: string; page: number | null }[];
    /** Why the reading cannot be accepted as it is, or null when it can. */
    problem: string | null;
    inUse: boolean;
  } | null;
  /** What the forms start with. The account number is never prefilled. */
  defaults: {
    lenderName: string;
    lenderPhone: string;
    amount: string;
    beneficiary: string;
    bankName: string;
  };
};

const maskRouting = (value: string): string => `•••••${lastFour(value)}`;
const maskAccount = (value: string): string => `•••${lastFour(value)}`;
const on = (at: string): string => shortDate(at.slice(0, 10));

function lenderEntry(ctx: WorkflowContext, party: Party): string {
  if (party.phone === undefined) return "No phone number is on file yet.";
  if (party.phoneEnteredBy === undefined || party.phoneEnteredAt === undefined) {
    return "Nobody has recorded who entered this number.";
  }
  const source = party.phoneSource === undefined ? "" : ` Source: ${party.phoneSource}.`;
  return `Entered by ${actorName(ctx, party.phoneEnteredBy)} on ${on(party.phoneEnteredAt)}.${source}`;
}

function instructionsModel(
  ctx: WorkflowContext,
  state: InstructionsState,
): PayoffSectionModel["instructions"] {
  const shown = state.requested ?? state.verified;
  if (shown === null) return null;
  const { details, verified } = state;
  const unverified = verified === null;
  let label = "Verified by phone";
  let tone: InstructionsTone = "clear";
  let detail = `Verified by phone on ${on(verified?.verifiedAt ?? "")}.`;
  if (state.changePending && unverified) {
    label = "Needs verifying";
    tone = "review";
    detail =
      "Not verified yet. A person has to phone the lender at the number on file before any money moves.";
  } else if (state.changePending) {
    label = "Change held, needs verifying";
    tone = "held";
    detail = `These differ from the instructions verified on ${on(verified?.verifiedAt ?? "")}. The release stays held until a person phones the number on file.`;
  }
  const rows = [
    { label: "Beneficiary", value: shown.payeeName },
    ...(details?.bankName == null ? [] : [{ label: "Bank", value: details.bankName }]),
    { label: "Routing", value: maskRouting(shown.routingNumber) },
    { label: "Account", value: maskAccount(shown.accountNumber) },
    ...(details?.phoneOnInstructions == null
      ? []
      : [
          {
            label: "Phone on the instructions",
            value: `${details.phoneOnInstructions} (shown for reference; never used to check a call)`,
          },
        ]),
  ];
  const entry =
    details == null
      ? null
      : `${details.source === "typed" ? "Typed in" : "Read from the wire document and accepted"} by ${actorName(ctx, details.enteredBy)} on ${on(details.enteredAt)}.`;
  return { label, tone, detail, rows, entry, partial: partialInstructionsProblem(state) };
}

function readModel(
  ctx: WorkflowContext,
  fileId: string,
  state: InstructionsState | undefined,
): PayoffSectionModel["read"] {
  const reading = readingOf(ctx, fileId, "wire-instructions");
  if (reading === undefined) return null;
  const labels = {
    beneficiary_name: "Beneficiary",
    bank_name: "Bank",
    routing_number: "Routing number",
    account_last_four: "Last four of the account",
  } as const;
  const rows = Object.entries(labels).flatMap(([key, label]) => {
    const value = reading.fields[key]?.value;
    if (value === undefined) return [];
    const accepted = value.status === "accepted" && typeof value.value === "string";
    return [
      {
        label,
        value: accepted ? String(value.value) : "Not read with confidence",
        quote: accepted ? value.quote : "",
        page: accepted ? value.page : null,
      },
    ];
  });
  const read = readInstructionsOf(ctx, fileId);
  const routing = read?.instructions.routingNumber ?? "";
  const problem =
    read === null
      ? "The assistant could not read every part of these instructions with confidence, so nothing is filled in for you. Type them in instead."
      : checkRoutingNumber(routing).valid
        ? null
        : "The routing number read from the document does not pass its check digit. It is never corrected here. Check the document, then type the instructions in.";
  const inUse =
    read !== null &&
    state?.details?.source === "wire-document" &&
    state.details.documentId === read.documentId &&
    state.requested?.accountNumber === read.instructions.accountNumber;
  return { rows, problem, inUse };
}

export function buildPayoffSection(
  ctx: WorkflowContext,
  fileId: string,
  actor: User,
): PayoffSectionModel | null {
  const file = ctx.store.files.get(ctx.tenantId, fileId);
  if (file === undefined) return null;
  const lender = file.parties.find((p) => p.role === "payoffLender");
  const facts = ctx.ledger.facts[fileId];
  const state = ctx.ledger.instructions[fileId];
  const cents = facts?.payoffEstimateCents ?? null;
  const entered = facts?.payoffEnteredBy;
  const instructions = state === undefined ? null : instructionsModel(ctx, state);
  return {
    fileId,
    slug: fileSlug(file.address),
    mayEnter: can(actor, "payoff:enter", { tenantId: ctx.tenantId, fileId }),
    lender:
      lender === undefined
        ? null
        : { name: lender.name, phone: lender.phone ?? null, entry: lenderEntry(ctx, lender) },
    amount: {
      display: money(cents),
      entry:
        entered == null
          ? null
          : `Entered by ${actorName(ctx, entered.userId)} on ${on(entered.at)}.`,
    },
    instructions,
    read: readModel(ctx, fileId, state),
    defaults: {
      lenderName: lender?.name ?? "",
      lenderPhone: lender?.phone ?? "",
      amount:
        cents === null ? "" : `${Math.trunc(cents / 100)}.${String(cents % 100).padStart(2, "0")}`,
      beneficiary: state?.requested?.payeeName ?? state?.verified?.payeeName ?? "",
      bankName: state?.details?.bankName ?? "",
    },
  };
}
