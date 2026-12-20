import type { User } from "@clearfile/core";
import {
  checkTypedDetails,
  type DemoRuntime,
  detailsOfFile,
  enterFileDetails,
  hasClosingDate,
  type TypedDetails,
  type TypedField,
  type TypedProblems,
} from "@clearfile/workflows";

/** What the "Type the details" form shows after it ran: null before the first try. */
export type TypedState = {
  ok: boolean;
  message: string;
  /** One plain sentence per field that was wrong, so each shows beside its own box. */
  problems: TypedProblems;
  /** Set when a new file was opened. */
  fileId?: string;
} | null;

export const TYPED_FIELDS: readonly TypedField[] = [
  "address",
  "state",
  "buyer",
  "seller",
  "price",
  "closingDate",
];

/** What a person typed, read out of a form post. Anything that is not text is empty. */
export function typedFromForm(read: (key: string) => string): TypedDetails {
  return {
    address: read("address"),
    state: read("state"),
    buyer: read("buyer"),
    seller: read("seller"),
    price: read("price"),
    closingDate: read("closingDate"),
  };
}

/** A person types the details of a deal in. They are saved as entered by that person. */
export function enterDetailsNow(
  rt: DemoRuntime,
  actor: User,
  input: TypedDetails,
  fileId?: string,
): NonNullable<TypedState> {
  const checked = checkTypedDetails(input);
  if (!checked.ok) {
    return {
      ok: false,
      message: "Check the details marked below.",
      problems: checked.problems,
    };
  }
  const saved = enterFileDetails(rt.ctx, actor, input, fileId);
  if (!saved.ok) {
    return { ok: false, message: saved.reason, problems: {} };
  }
  return {
    ok: true,
    message:
      fileId === undefined
        ? "The file is open. Everything here was entered by you."
        : "Saved. Everything here was entered by you.",
    problems: {},
    fileId: saved.value.fileId,
  };
}

/** What still has to be added before a typed file can start, in plain words. */
export function missingToStart(rt: DemoRuntime, fileId: string): string[] {
  const file = rt.ctx.store.files.get(rt.ctx.tenantId, fileId);
  if (file === undefined) return [];
  return [
    ...(["buyer", "seller"] as const)
      .filter((role) => !file.parties.some((p) => p.role === role))
      .map((role) => `the ${role}'s name`),
    ...(hasClosingDate(file) ? [] : ["the closing date"]),
  ];
}

export { detailsOfFile };
