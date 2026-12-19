import type { User } from "@clearfile/core";
import { can } from "@clearfile/core";
import { addUploadedPdf, type DemoRuntime, processDocument } from "@clearfile/workflows";
import type { ActionResult } from "./commands";
import { ROLE_LABEL } from "./team";
import { cleanFileName, preparePdf, UNEXPECTED_MESSAGE } from "./upload-prepare";
import { UPLOAD_KINDS } from "./upload-rules";

const NO_KIND_MESSAGE = "Choose what kind of document this is.";
const NO_ANSWER_MESSAGE =
  "The AI service did not answer, so none of the values were read. They wait for a person.";

export { cleanFileName, looksLikePdf } from "./upload-prepare";

export type UploadInput = {
  fileId: string;
  /** What the person said the document is. Checked against the kinds we know. */
  kind: string;
  fileName: string;
  /** The PDF. Held for this call only: it is never stored, written to disk or logged. */
  bytes: Uint8Array;
  /** Who is signed in (their email), for the daily AI limit. Absent when nobody signs in. */
  person?: string | null;
};

const refused = (message: string): ActionResult => ({ ok: false, message });

/**
 * What a person is told when a PDF is kept but a person has to read it. The file stays on the file,
 * so nothing they uploaded is lost, and no model is asked to guess.
 */
const held = (message: string): ActionResult => ({ ok: true, message });

/**
 * A person uploads a real PDF on a file. Every limit is checked before the file is parsed and the
 * text layer is read locally. Pages with no text (scans) are drawn as pictures and transcribed by
 * the model, twice; a value from such a page always waits for a person. The model is first asked
 * what kind of document this is, and a mismatch means nothing is read. Anything that fails on the
 * way keeps the file with a person and never throws. Then the existing three-read flow runs:
 * quotes are checked against their pages, anything unproven goes to a person, and the audit trail
 * records the upload and the read. When live AI is off nothing is stored, so the demo cannot
 * invent a reading.
 */
export async function uploadPdf(
  rt: DemoRuntime,
  actor: User,
  input: UploadInput,
): Promise<ActionResult> {
  try {
    return await readUpload(rt, actor, input);
  } catch {
    // Nothing here is meant to throw. If something does, a person gets a plain sentence, never
    // an error page or a library message, and a file already stored stays stored.
    return refused(UNEXPECTED_MESSAGE);
  }
}

async function readUpload(rt: DemoRuntime, actor: User, input: UploadInput): Promise<ActionResult> {
  const { ctx } = rt;
  if (!can(actor, "document:upload", { tenantId: ctx.tenantId, fileId: input.fileId })) {
    return refused(`A ${ROLE_LABEL[actor.role].toLowerCase()} cannot upload documents.`);
  }
  if (ctx.store.files.get(ctx.tenantId, input.fileId) === undefined) {
    return refused("That file was not found.");
  }
  const kind = UPLOAD_KINDS.find((entry) => entry.value === input.kind);
  if (kind === undefined) return refused(NO_KIND_MESSAGE);
  const prepared = await preparePdf(rt, input, kind.value);
  if (!prepared.ok) return refused(prepared.message);
  const { pages, scanPages } = prepared;
  const base = {
    fileId: input.fileId,
    aiKind: kind.value,
    fileName: cleanFileName(input.fileName),
  };
  if (prepared.hold !== undefined) {
    const kept = addUploadedPdf(ctx, actor, { ...base, pages, hold: prepared.hold });
    return kept.ok ? held(prepared.hold) : refused(kept.reason);
  }

  const added = addUploadedPdf(ctx, actor, { ...base, pages, scanPages });
  if (!added.ok) return refused(added.reason);
  const read = await processDocument(ctx, added.value.documentId, rt.transport, {
    checkKind: true,
  });
  if (!read.ok) return refused(read.reason);
  if (read.value.reads.every((outcome) => !outcome.ok)) return refused(NO_ANSWER_MESSAGE);
  const fields = Object.values(read.value.fields);
  const accepted = fields.filter((f) => f.value.status === "accepted").length;
  const waiting = scanPages.length > 0 ? " Values from scanned pages always wait for you." : "";
  return {
    ok: true,
    message: `Read three times. ${accepted} of ${fields.length} values accepted, the rest wait for you.${waiting}`,
  };
}
