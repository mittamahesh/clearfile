import { type ModelTransport, type ResaleReading, readResalePackage } from "@clearfile/ai";
import { can, ok, type Result, refuse, type User } from "@clearfile/core";
import { checkEntry, typeOfPath } from "./resale-entry";
import { buildFacts, editableFacts } from "./resale-facts";
import { type ResaleRecord, SYSTEM_ACTOR, type WorkflowContext } from "./state";

/** Shown when neither read answered: nothing is kept, so a half-empty reading cannot look complete. */
export const RESALE_READ_FAILED_MESSAGE =
  "The AI service did not answer, so the package was not read. Nothing was kept. Try again later.";

/** The id every package is read under. It is in the request, so a recorded demo answer matches any file. */
export const RESALE_PACKAGE_ID = "resale-package";

export type ResaleSource = {
  fileName: string;
  /** One array of text lines per page. */
  pages: string[][];
  /** Pages (from 1) a model transcribed from a picture: nothing quoted from them is accepted. */
  scanPages?: number[];
};

export type ResaleRead = { message: string; certificateItems: number; accepted: number };

/** The resale package of a file, if one was read. */
export function resaleOf(ctx: WorkflowContext, fileId: string): ResaleRecord | undefined {
  return ctx.ledger.resale?.[fileId];
}

function counts(reading: ResaleReading): { items: number; accepted: number } {
  const values = Object.values(reading.certificate);
  return {
    items: values.length,
    accepted: values.filter((value) => value.status === "accepted").length,
  };
}

/**
 * Reads a resale package for a file, twice. What both reads agree on, with a quote on its page, is
 * kept as read; everything else waits for a person. Reading a new package on a file replaces its
 * earlier one, and the audit trail says so. Nothing is sent to anyone and nothing is verified.
 */
export async function readResale(
  ctx: WorkflowContext,
  actor: User,
  transport: ModelTransport,
  fileId: string,
  source: ResaleSource,
): Promise<Result<ResaleRead>> {
  if (!can(actor, "document:upload", { tenantId: ctx.tenantId, fileId })) {
    return refuse(`A ${actor.role} cannot upload documents`);
  }
  if (ctx.store.files.get(ctx.tenantId, fileId) === undefined) return refuse("File not found");
  const scanPages = source.scanPages ?? [];
  const reading = await readResalePackage(
    {
      id: RESALE_PACKAGE_ID,
      pages: source.pages.map((lines, index) => ({
        page: index + 1,
        lines,
        ...(scanPages.includes(index + 1) ? { source: "scan" as const } : {}),
      })),
    },
    transport,
  );
  if (reading.reads.every((read) => !read.ok)) return refuse(RESALE_READ_FAILED_MESSAGE);
  const earlier = resaleOf(ctx, fileId);
  const record: ResaleRecord = {
    fileId,
    fileName: source.fileName,
    readAt: ctx.deps.now(),
    readBy: actor.id,
    pages: source.pages,
    scanPages,
    reading,
    edits: {},
  };
  ctx.ledger.resale = { ...(ctx.ledger.resale ?? {}), [fileId]: record };
  const { items, accepted } = counts(reading);
  ctx.audit.record({
    tenantId: ctx.tenantId,
    actorId: actor.id,
    action: "resale.uploaded",
    subject: { type: "file", id: fileId },
    before: earlier === undefined ? null : `replaced ${earlier.fileName}`,
    after: `${source.fileName}: ${source.pages.length} pages`,
  });
  ctx.audit.record({
    tenantId: ctx.tenantId,
    actorId: SYSTEM_ACTOR,
    action: "resale.read",
    subject: { type: "file", id: fileId },
    before: null,
    after: `${source.fileName}: ${accepted} of ${items} certificate items accepted by two reads; ${reading.policies.length} policies, ${reading.fees.length} fees`,
  });
  return ok({
    certificateItems: items,
    accepted,
    message: `Read twice. ${accepted} of ${items} certificate items accepted, the rest wait for you.${scanPages.length > 0 ? " Values from scanned pages always wait for you." : ""}`,
  });
}

/**
 * A person types or chooses a value the reads could not settle (or corrects one they did). It is
 * checked for its kind, kept beside the AI's reading, and written to the audit trail with who,
 * when and why. The AI's candidates stay on record. A note is required.
 */
export function enterResaleValue(
  ctx: WorkflowContext,
  actor: User,
  input: { fileId: string; path: string; value: string; note: string },
): Result<string> {
  if (!can(actor, "requirement:update", { tenantId: ctx.tenantId, fileId: input.fileId })) {
    return refuse(`A ${actor.role} cannot enter values`);
  }
  const record = resaleOf(ctx, input.fileId);
  if (record === undefined) return refuse("There is no resale package on this file");
  const type = typeOfPath(input.path);
  const facts = buildFacts(record);
  const fact = editableFacts(facts).find((entry) => entry.path === input.path);
  if (type === null || fact === undefined) return refuse("That value is not in this package");
  const note = input.note.trim();
  if (note === "") return refuse("Add a short note on why you entered this value");
  const checked = checkEntry(type, input.value);
  if (!checked.ok) return refuse(checked.reason);
  const at = ctx.deps.now();
  record.edits[input.path] = { value: checked.value, by: actor.id, at, note, was: fact.value };
  ctx.audit.record({
    tenantId: ctx.tenantId,
    actorId: actor.id,
    action: "resale.value-entered",
    subject: { type: "file", id: input.fileId },
    before: `${fact.label}: ${fact.value ?? fact.state}`,
    after: `${fact.label} = ${checked.value} (${note})`,
  });
  return ok(checked.value);
}
