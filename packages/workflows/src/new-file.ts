import {
  can,
  isUnknownClosing,
  ok,
  type Party,
  type Result,
  refuse,
  type TitleFile,
  UNKNOWN_CLOSING_DATE,
  type User,
} from "@clearfile/core";
import { isValidIsoDate, parseMoney, parseStateCode } from "@clearfile/rules";
import { enteredState, stateFromReading } from "./file-state";
import { money } from "./format";
import type { FileFacts, WorkflowContext } from "./state";

/** What a file is called until a person (or a reading) supplies its address. */
export const NEW_FILE_TITLE = "New file (address to confirm)";
/** True for a file this app opened from a typed entry or a read contract (not the demo seed). */
export const isNewFileId = (fileId: string): boolean => fileId.startsWith("file-new-");

export const hasClosingDate = (file: Pick<TitleFile, "closingDate">): boolean =>
  !isUnknownClosing(file.closingDate);

const LIMITS = { address: 200, name: 120 } as const;
/** The most a typed price may be, in whole dollars. A typo of a few extra digits is refused. */
const MAX_PRICE_DOLLARS = 999_999_999;

/** What a person typed, exactly as the form sent it. */
export type TypedDetails = {
  address: string;
  /** Two-letter state code. The form fills it from the address; a person can change it. */
  state: string;
  buyer: string;
  seller: string;
  /** Whole dollars, with or without a $ and commas. */
  price: string;
  /** YYYY-MM-DD, or empty. */
  closingDate: string;
};

export type TypedField = keyof TypedDetails;
export type TypedProblems = Partial<Record<TypedField, string>>;

export type CleanDetails = {
  address: string;
  state: string;
  buyer: string | null;
  seller: string | null;
  priceCents: number | null;
  closingDate: string | null;
};

const hasControlCharacters = (text: string): boolean =>
  [...text].some((ch) => ch < " " || ch === "\u007f");

function cleanText(raw: string, label: string, max: number): [string | null, string | null] {
  const text = raw.replace(/\s+/g, " ").trim();
  if (hasControlCharacters(raw.replace(/\s/g, " ")))
    return [null, `${label} has a character we cannot use.`];
  if (text.length > max) return [text, `${label} is too long. Keep it under ${max} characters.`];
  return [text === "" ? null : text, null];
}

/** Turns "$425,000" into cents. Cents are refused: the price is entered in whole dollars. */
function priceToCents(raw: string): [number | null, string | null] {
  const text = raw.trim();
  if (text === "") return [null, null];
  if (!/^\$?\s*\d{1,3}(,\d{3})+$|^\$?\s*\d+$/.test(text)) {
    return [null, "Enter the price in whole dollars, like 425000."];
  }
  const dollars = Number(text.replace(/[$,\s]/g, ""));
  if (dollars === 0)
    return [null, "The price cannot be zero. Leave it empty if you do not know it."];
  if (dollars > MAX_PRICE_DOLLARS) return [null, "That price looks too large. Check the digits."];
  const cents = parseMoney(`${dollars}.00`);
  return cents.ok ? [cents.value, null] : [null, "Enter the price in whole dollars, like 425000."];
}

/** Checks what a person typed and explains each problem in plain words. Nothing is changed. */
export function checkTypedDetails(
  input: TypedDetails,
): { ok: true; value: CleanDetails } | { ok: false; problems: TypedProblems } {
  const problems: TypedProblems = {};
  const [address, addressProblem] = cleanText(input.address, "The address", LIMITS.address);
  if (addressProblem !== null) problems.address = addressProblem;
  else if (address === null) problems.address = "Enter the property address.";
  const state = parseStateCode(input.state);
  if (state === null) {
    problems.state =
      input.state.trim() === "" ? "Choose the state." : "Choose a two-letter state, like WA.";
  }
  const [buyer, buyerProblem] = cleanText(input.buyer, "The buyer's name", LIMITS.name);
  if (buyerProblem !== null) problems.buyer = buyerProblem;
  const [seller, sellerProblem] = cleanText(input.seller, "The seller's name", LIMITS.name);
  if (sellerProblem !== null) problems.seller = sellerProblem;
  const [priceCents, priceProblem] = priceToCents(input.price);
  if (priceProblem !== null) problems.price = priceProblem;
  const closing = input.closingDate.trim();
  if (closing !== "" && !isValidIsoDate(closing)) {
    problems.closingDate = "Enter a real date, like 2027-01-15.";
  }
  if (Object.keys(problems).length > 0 || address === null || state === null) {
    return { ok: false, problems };
  }
  return {
    ok: true,
    value: {
      address,
      state,
      buyer,
      seller,
      priceCents,
      closingDate: closing === "" ? null : closing,
    },
  };
}

const partiesOf = (buyer: string | null, seller: string | null): Party[] => [
  ...(buyer === null ? [] : [{ role: "buyer" as const, name: buyer }]),
  ...(seller === null ? [] : [{ role: "seller" as const, name: seller }]),
];

function defaultFacts(ctx: WorkflowContext, suffix: string): FileFacts {
  return {
    loanNumber: null,
    orderNumber: `NEW-${suffix}`,
    lenderName: null,
    payoffEstimateCents: null,
    loanPrincipalCents: null,
    rateThousandthsPercent: null,
    closingDayOwner: "buyer",
    taxYear: Number(ctx.deps.now().slice(0, 4)),
    feeLines: [],
    cdReceivedOn: null,
    credits: [],
    settlementSignoff: null,
    purchasePriceCents: null,
  };
}

export type NewFileInput = {
  address: string | null;
  parties: Party[];
  closingDate: string | null;
  priceCents?: number | null;
  /**
   * A state a person entered. Without it the state is read from the address; when the address has
   * none, the office's home state is used and the file asks a person to confirm it.
   */
  state?: string;
  /** Why the file exists, for the audit trail: "typed in", "read from contract.pdf". */
  origin: string;
};

/**
 * Opens an empty file at intake. Anything not given stays unknown: the file is titled "New file
 * (address to confirm)" until an address is supplied, and the closing date is the unknown date.
 */
export function openNewFile(
  ctx: WorkflowContext,
  user: User,
  input: NewFileInput,
): Result<{ fileId: string }> {
  if (!can(user, "file:create", { tenantId: ctx.tenantId })) {
    return refuse(`A ${user.role} cannot start a file`);
  }
  const suffix = ctx.deps.newId();
  const id = `file-new-${suffix}`;
  const at = ctx.deps.now();
  const file: TitleFile = {
    id,
    tenantId: ctx.tenantId,
    address: input.address ?? NEW_FILE_TITLE,
    type: "purchase",
    ...(input.state === undefined ? stateFromReading(input.address) : enteredState(input.state)),
    stage: "intake",
    parties: input.parties,
    closingDate: input.closingDate ?? UNKNOWN_CLOSING_DATE,
    stageHistory: [{ from: null, to: "intake", at, actorId: user.id }],
  };
  ctx.store.files.put(ctx.tenantId, file);
  ctx.ledger.facts[id] = {
    ...defaultFacts(ctx, suffix.slice(0, 8).toUpperCase()),
    ...(input.priceCents === undefined ? {} : { purchasePriceCents: input.priceCents }),
  };
  ctx.ledger.contacts[id] = {};
  ctx.audit.record({
    tenantId: ctx.tenantId,
    actorId: user.id,
    action: "file.opened",
    subject: { type: "file", id },
    before: null,
    after: `${file.address} (${input.origin})`,
  });
  return ok({ fileId: id });
}

/**
 * A person gives only the address of a file whose documents have no contract to read it from. The
 * state comes from the address (when the address has none, it is "assumed" and a person must
 * confirm it before the file starts). Everything else stays unknown. The address is theirs, not an
 * AI reading, and the audit trail says so.
 */
export function openFileFromAddress(
  ctx: WorkflowContext,
  user: User,
  raw: string,
): Result<{ fileId: string }> {
  const [address, problem] = cleanText(raw, "The address", LIMITS.address);
  if (problem !== null) return refuse(problem);
  if (address === null) return refuse("Enter the property address.");
  const opened = openNewFile(ctx, user, {
    address,
    parties: [],
    closingDate: null,
    origin: `address typed in by ${user.name}`,
  });
  if (!opened.ok) return opened;
  ctx.audit.record({
    tenantId: ctx.tenantId,
    actorId: user.id,
    action: "file.details-entered",
    subject: { type: "file", id: opened.value.fileId },
    before: null,
    after: `address ${address} (entered by ${user.name})`,
  });
  return opened;
}

function describeEntered(details: CleanDetails): string {
  const parts = [
    `address ${details.address}`,
    `state ${details.state}`,
    details.buyer === null ? null : `buyer ${details.buyer}`,
    details.seller === null ? null : `seller ${details.seller}`,
    details.priceCents === null ? null : `price ${money(details.priceCents)}`,
    details.closingDate === null ? null : `closing ${details.closingDate}`,
  ];
  return parts.filter((part) => part !== null).join(", ");
}

/**
 * A person types the details of a deal in. The values are theirs, not an AI reading: there is no
 * quote, and the audit event says they were entered by this person. With `fileId` it completes a
 * file that is still at intake and has no contract read; without it, a new file is opened.
 */
export function enterFileDetails(
  ctx: WorkflowContext,
  user: User,
  input: TypedDetails,
  fileId?: string,
): Result<{ fileId: string }> {
  const checked = checkTypedDetails(input);
  if (!checked.ok) return refuse(Object.values(checked.problems)[0] ?? "Check the details.");
  const details = checked.value;
  const note = `entered by ${user.name}`;
  if (fileId === undefined) {
    const opened = openNewFile(ctx, user, {
      address: details.address,
      state: details.state,
      parties: partiesOf(details.buyer, details.seller),
      closingDate: details.closingDate,
      priceCents: details.priceCents,
      origin: `typed in by ${user.name}`,
    });
    if (!opened.ok) return opened;
    ctx.audit.record({
      tenantId: ctx.tenantId,
      actorId: user.id,
      action: "file.details-entered",
      subject: { type: "file", id: opened.value.fileId },
      before: null,
      after: `${describeEntered(details)} (${note})`,
    });
    return opened;
  }
  const file = ctx.store.files.get(ctx.tenantId, fileId);
  if (file === undefined) return refuse("File not found");
  if (!can(user, "file:advance", { tenantId: ctx.tenantId, fileId })) {
    return refuse(`A ${user.role} cannot change a file`);
  }
  if (file.stage !== "intake") return refuse("The file has started, so its details are fixed here");
  if (Object.values(ctx.ledger.readings).some((r) => r.fileId === fileId)) {
    return refuse("A contract was read for this file. Settle its values on the review screen");
  }
  const before = describeFile(ctx, file);
  ctx.store.files.put(ctx.tenantId, {
    ...file,
    address: details.address,
    ...enteredState(details.state),
    // Only the buyer and the seller are on this form. Anyone else on the file (a payoff lender with
    // the phone number kept for call-backs, an agent) was added somewhere else and stays as it was.
    parties: [
      ...partiesOf(details.buyer, details.seller),
      ...file.parties.filter((p) => p.role !== "buyer" && p.role !== "seller"),
    ],
    closingDate: details.closingDate ?? UNKNOWN_CLOSING_DATE,
  });
  const facts = ctx.ledger.facts[fileId];
  if (facts !== undefined) facts.purchasePriceCents = details.priceCents;
  ctx.audit.record({
    tenantId: ctx.tenantId,
    actorId: user.id,
    action: "file.details-entered",
    subject: { type: "file", id: fileId },
    before,
    after: `${describeEntered(details)} (${note})`,
  });
  return ok({ fileId });
}

function describeFile(ctx: WorkflowContext, file: TitleFile): string {
  const price = ctx.ledger.facts[file.id]?.purchasePriceCents ?? null;
  return describeEntered({
    address: file.address,
    state: file.state,
    buyer: file.parties.find((p) => p.role === "buyer")?.name ?? null,
    seller: file.parties.find((p) => p.role === "seller")?.name ?? null,
    priceCents: price,
    closingDate: hasClosingDate(file) ? file.closingDate : null,
  });
}

/** What a file holds, in the shape of the typed form, so the form can show it again. */
export const detailsOfFile = (ctx: WorkflowContext, fileId: string): TypedDetails | null => {
  const file = ctx.store.files.get(ctx.tenantId, fileId);
  if (file === undefined) return null;
  const cents = ctx.ledger.facts[fileId]?.purchasePriceCents ?? null;
  return {
    address: file.address === NEW_FILE_TITLE ? "" : file.address,
    state: file.state,
    buyer: file.parties.find((p) => p.role === "buyer")?.name ?? "",
    seller: file.parties.find((p) => p.role === "seller")?.name ?? "",
    price: cents === null ? "" : String(Math.round(cents / 100)),
    closingDate: hasClosingDate(file) ? file.closingDate : "",
  };
};
