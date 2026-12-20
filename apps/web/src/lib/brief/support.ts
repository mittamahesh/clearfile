import { formatShortDate } from "../format";
import type {
  BriefAction,
  BriefInput,
  Draft,
  Evidence,
  FieldRead,
  Gate,
  GateId,
  Reading,
  ReadingKind,
  Req,
} from "./types";

export const places = (i: Pick<BriefInput, "fileId" | "slug">) => ({
  docs: `/files/${i.fileId}#docs`,
  requirements: `/files/${i.fileId}#req`,
  followUps: `/files/${i.fileId}#follow-ups`,
  money: `/money?file=${i.slug}`,
  settlement: `/files/${i.fileId}/settlement`,
  resale: `/files/${i.fileId}/resale`,
  review: (documentId: string) => `/files/${i.fileId}?doc=${documentId}#review`,
  payoff: (part: string) => `/files/${i.fileId}#payoff-${part}`,
  start: `/files/new?file=${i.fileId}`,
});

export const reading = (i: BriefInput, kind: ReadingKind): Reading | null =>
  i.readings[kind] ?? null;

export const req = (i: BriefInput, code: string): Req | null =>
  i.requirements.find((r) => r.code === code) ?? null;

/** The value of a field only when it was accepted. Anything else is unknown. */
export function accepted(r: Reading | null, key: string): FieldRead | null {
  const field = r?.fields[key];
  return field !== undefined && field.status === "accepted" && field.value !== null ? field : null;
}

/** True when every value of the reading is accepted. An empty reading is not. */
export function allAccepted(r: Reading): boolean {
  const fields = Object.values(r.fields);
  return fields.length > 0 && fields.every((f) => f.status === "accepted");
}

export function evidenceOf(
  i: BriefInput,
  r: Reading | null,
  field: FieldRead | null,
): Evidence | null {
  if (r === null || field === null || field.quote === null || field.page === null) return null;
  return { quote: field.quote, page: field.page, href: places(i).review(r.documentId) };
}

export function gate(
  id: GateId,
  label: string,
  rest: Omit<Gate, "id" | "label" | "held" | "evidence" | "notes"> &
    Partial<Pick<Gate, "held" | "evidence" | "notes">>,
): Gate {
  return { id, label, held: false, evidence: null, notes: [], ...rest };
}

/** When a step is due: overdue, or before closing, or nothing when no date is known. */
export function whenOf(i: BriefInput, due: string | null = null): string | null {
  if (due !== null && due < i.today) return `Overdue since ${formatShortDate(due)}`;
  if (i.closingDate !== null) return `Before closing on ${formatShortDate(i.closingDate)}`;
  return null;
}

export const roleName = (role: string): string => role.charAt(0).toUpperCase() + role.slice(1);

/**
 * A document that is not on the file yet. Asked for and no reply: waiting on others. Overdue and
 * nobody asked: it needs a person. Otherwise it is simply not seen yet. Never clear.
 */
export function missing(
  i: BriefInput,
  id: GateId,
  label: string,
  noun: string,
  code: string,
  who: string,
): Gate {
  const r = req(i, code);
  const places_ = places(i);
  const upload: BriefAction = {
    label: `Add the ${noun}`,
    href: places_.docs,
    who,
    when: whenOf(i, r?.dueAt ?? null),
  };
  if (r?.open && r.received) {
    return gate(id, label, {
      state: "needs-you",
      sentence: `A ${noun} is on file but has not been read.`,
      action: { ...upload, label: `Read the ${noun}` },
    });
  }
  if (r?.open && r.askedOn !== null) {
    return gate(id, label, {
      state: "waiting",
      sentence: `Asked for the ${noun} on ${formatShortDate(r.askedOn)}. No reply yet.`,
      action: {
        label: "See the follow-ups",
        href: places_.followUps,
        who: "Others",
        when: null,
      },
    });
  }
  const draft: Draft | null = i.drafts.find((d) => d.requirementCode === code) ?? null;
  if (r?.open && r.dueAt < i.today) {
    return gate(id, label, {
      state: "needs-you",
      sentence: `The ${noun} is overdue since ${formatShortDate(r.dueAt)} and nobody has asked for it yet.`,
      action:
        draft === null
          ? { label: `Ask for the ${noun}`, href: places_.requirements, who, when: upload.when }
          : {
              label: `Approve the drafted follow-up for the ${noun}`,
              href: places_.followUps,
              who: draft.approver ?? "A second person",
              when: upload.when,
            },
    });
  }
  const due = r?.open ? ` It is needed by ${formatShortDate(r.dueAt)}.` : "";
  return gate(id, label, {
    state: "not-seen",
    sentence: `No ${noun} has been read yet.${due}`,
    action: upload,
  });
}

/** "1250.00" as whole cents, or null for anything that is not a plain two-place amount. */
export function centsOf(value: string | null | undefined): number | null {
  const match = value == null ? null : /^(\d+)\.(\d{2})$/.exec(value);
  return match === null ? null : Number(`${match[1]}${match[2]}`);
}
