import { z } from "zod";
import { isIsoDate } from "./dates";
import { STAGES } from "./stages";

const id = z.string().min(1);
const isoDate = z.string().refine(isIsoDate, "must be a calendar date, YYYY-MM-DD");
const isoTime = z.string().refine((s) => !Number.isNaN(Date.parse(s)), "must be an ISO timestamp");

export const ROLES = ["processor", "closer", "manager", "client"] as const;
export const RoleSchema = z.enum(ROLES);
export type Role = z.infer<typeof RoleSchema>;

export const PRACTICE_MODELS = ["escrow", "attorney", "title-company"] as const;
export const PracticeModelSchema = z.enum(PRACTICE_MODELS);
export type PracticeModel = z.infer<typeof PracticeModelSchema>;

export const StageSchema = z.enum(STAGES);

export const TenantSchema = z.object({ id, name: z.string().min(1) });
export type Tenant = z.infer<typeof TenantSchema>;

export const UserSchema = z.object({
  id,
  tenantId: id,
  name: z.string().min(1),
  role: RoleSchema,
  /** A client user is a read-only status link for exactly one file. */
  fileId: id.optional(),
});
export type User = z.infer<typeof UserSchema>;

export const PARTY_ROLES = ["buyer", "seller", "lender", "payoffLender", "agent"] as const;
export const PartySchema = z.object({
  role: z.enum(PARTY_ROLES),
  name: z.string().min(1),
  /** A phone number kept on the file, for call-back checks. Never one taken from an email. */
  phone: z.string().optional(),
  /** Who typed that phone number in, and when. A number nobody typed in has no entry here. */
  phoneEnteredBy: id.optional(),
  phoneEnteredAt: isoTime.optional(),
  /** Where the person got the number. It is never the payment instructions or an email. */
  phoneSource: z.string().optional(),
});
export type Party = z.infer<typeof PartySchema>;

export const StageHistoryEntrySchema = z.object({
  from: StageSchema.nullable(),
  to: StageSchema,
  at: isoTime,
  actorId: id,
  note: z.string().optional(),
});
export type StageHistoryEntry = z.infer<typeof StageHistoryEntrySchema>;

export const TitleFileSchema = z.object({
  id,
  tenantId: id,
  address: z.string().min(1),
  type: z.enum(["purchase", "refinance"]),
  /** Two-letter US state code. */
  state: z.string().length(2),
  /**
   * Where `state` came from: read from the address, entered by a person, or assumed because the
   * address gives none (a person is asked to confirm it). Absent on a file made before this was
   * recorded, which is treated as settled.
   */
  stateSource: z.enum(["address", "entered", "assumed"]).optional(),
  statePracticeModel: PracticeModelSchema,
  stage: StageSchema,
  parties: z.array(PartySchema),
  closingDate: isoDate,
  stageHistory: z.array(StageHistoryEntrySchema),
});
export type TitleFile = z.infer<typeof TitleFileSchema>;

export const DOCUMENT_KINDS = [
  "purchase-contract",
  "commitment",
  "payoff-letter",
  "wire-instructions",
  "hoa-letter",
  "closing-disclosure",
  "lender-instructions",
  "escrow-instructions",
  "attorney-review-letter",
  "lien-search-report",
  "municipal-search-response",
  "assessor-record",
  "other",
] as const;
export const DocumentKindSchema = z.enum(DOCUMENT_KINDS);
export type DocumentKind = z.infer<typeof DocumentKindSchema>;

export const DocumentSchema = z.object({
  id,
  tenantId: id,
  fileId: id,
  kind: DocumentKindSchema,
  /** One array of text lines per page. Page 1 is `pages[0]`. */
  pages: z.array(z.array(z.string())),
});
export type Document = z.infer<typeof DocumentSchema>;

/**
 * A value the AI read. It always carries the verbatim quote and the page.
 * An unknown value is null, never zero or an empty string.
 */
export const ExtractedValueSchema = z
  .object({
    value: z.union([z.string(), z.number()]).nullable(),
    quote: z.string(),
    page: z.number().int().min(1),
    status: z.enum(["accepted", "needs-human", "unknown"]),
  })
  .superRefine((v, ctx) => {
    if (v.status === "unknown" && v.value !== null) {
      ctx.addIssue({ code: "custom", message: "an unknown value must be null" });
    }
    if (v.status === "accepted" && (v.value === null || v.quote.trim() === "")) {
      ctx.addIssue({ code: "custom", message: "an accepted value needs a value and a quote" });
    }
  });
export type ExtractedValue = z.infer<typeof ExtractedValueSchema>;

export const SEVERITIES = ["critical", "high", "medium", "low"] as const;
export const SeveritySchema = z.enum(SEVERITIES);
export type Severity = z.infer<typeof SeveritySchema>;

export const RequirementSchema = z.object({
  id,
  tenantId: id,
  fileId: id,
  code: z.string().min(1),
  label: z.string().min(1),
  /** The document kind that satisfies it, or null when a person confirms it by hand. */
  documentKind: DocumentKindSchema.nullable(),
  ownerRole: RoleSchema,
  dueAt: isoDate,
  status: z.enum(["open", "satisfied", "waived"]),
  satisfiedByDocumentId: id.optional(),
  waivedReason: z.string().optional(),
  waivedBy: id.optional(),
});
export type Requirement = z.infer<typeof RequirementSchema>;

export const QueueItemSchema = z.object({
  id,
  tenantId: id,
  fileId: id,
  reason: z.string().min(1),
  severity: SeveritySchema,
  owner: RoleSchema,
  dueAt: isoDate.nullable(),
  source: z.object({ type: z.enum(["requirement", "conflict"]), id }),
});
export type QueueItem = z.infer<typeof QueueItemSchema>;

export const ApprovalSubjectSchema = z.object({
  type: z.enum(["draft", "waiver", "settlement", "money-release"]),
  id,
});
export type ApprovalSubject = z.infer<typeof ApprovalSubjectSchema>;

export const ApprovalSchema = z.object({
  id,
  tenantId: id,
  subject: ApprovalSubjectSchema,
  requestedBy: id,
  requiredApprovers: z.number().int().min(1),
  approvals: z.array(
    z.object({
      userId: id,
      at: isoTime,
      /**
       * What the approver approved, for a request that is about one fixed thing (a money release is
       * about the verified payment instructions). Left out on older approvals, which then never
       * count toward such a request.
       */
      instructions: z.string().optional(),
      /**
       * When the approver was last added to the office (see `PresentPerson.memberSince`). A person
       * who is removed and added again has the same id but a new time, so an approval given before
       * does not come back with them. Left out for people who cannot be removed in the app.
       */
      memberSince: z.number().optional(),
    }),
  ),
  /** The same for the person who requested. */
  requestedBySince: z.number().optional(),
  status: z.enum(["pending", "approved"]),
});
export type Approval = z.infer<typeof ApprovalSchema>;

export const DraftMessageSchema = z.object({
  id,
  tenantId: id,
  fileId: id,
  to: z.string().min(1),
  subject: z.string(),
  body: z.string(),
  createdBy: id,
  status: z.enum(["draft", "approved", "sent"]),
  approvalId: id.optional(),
  sentAt: isoTime.optional(),
});
export type DraftMessage = z.infer<typeof DraftMessageSchema>;

export const AuditEventSchema = z.object({
  id,
  tenantId: id,
  seq: z.number().int().min(0),
  actorId: id,
  action: z.string().min(1),
  subject: z.object({ type: z.string().min(1), id }),
  before: z.string().nullable(),
  after: z.string().nullable(),
  at: isoTime,
  prevHash: z.string(),
  hash: z.string(),
});
export type AuditEvent = z.infer<typeof AuditEventSchema>;
