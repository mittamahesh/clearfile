import { can, type User } from "@clearfile/core";
import {
  confirmSuggestion,
  type DemoRuntime,
  dropDocument,
  openFileFromAddress,
} from "@clearfile/workflows";
import { notReadYetProblem } from "../intake-flow";
import { INTAKE_MAX_BYTES } from "../intake-limits";
import type { ActionResult } from "./commands";
import { readCounts } from "./drop-model";
import { DROP_TOO_BIG_MESSAGE } from "./drop-plan";
import type { DropResult } from "./drop-run";
import { ROLE_LABEL } from "./team";
import {
  cleanFileName,
  looksLikePdf,
  NO_FILE_MESSAGE,
  NOT_PDF_MESSAGE,
  preparePdf,
  TOO_MANY_PAGES_MESSAGE,
  UNEXPECTED_MESSAGE,
} from "./upload-prepare";
import { LIVE_OFF_MESSAGE, TOO_BIG_MESSAGE } from "./upload-rules";
import { TOO_MANY_SCANS_MESSAGE } from "./upload-scan";

export const DROP_LIVE_OFF_MESSAGE = `${LIVE_OFF_MESSAGE} Try the sample contract, or type the details.`;

const refused = (message: string): DropResult => ({ status: "refused", message });

/** Reasons that mean "too big": a person can act on them, so they are told how. */
const TOO_LARGE = new Set([TOO_BIG_MESSAGE, TOO_MANY_PAGES_MESSAGE, TOO_MANY_SCANS_MESSAGE]);

export type DropInput = {
  /** The file the document goes on, or null when the stack has no file yet. */
  fileId: string | null;
  fileName: string;
  /** The PDF. Held for this call only: it is never stored, written to disk or logged. */
  bytes: Uint8Array;
  person?: string | null;
};

function denied(rt: DemoRuntime, actor: User, fileId: string | null): string | null {
  const tenantId = rt.ctx.tenantId;
  if (fileId === null) {
    return can(actor, "file:create", { tenantId })
      ? null
      : `A ${ROLE_LABEL[actor.role].toLowerCase()} cannot start a file.`;
  }
  if (!can(actor, "document:upload", { tenantId, fileId })) {
    return `A ${ROLE_LABEL[actor.role].toLowerCase()} cannot upload documents.`;
  }
  return rt.ctx.store.files.get(tenantId, fileId) === undefined ? "That file was not found." : null;
}

/**
 * One document of a dropped stack. Every limit is checked before the file is parsed (role, size,
 * the PDF signature, live AI, pages, scans, the daily AI limit), then the assistant says what
 * kind of document it is and the reader for that kind reads it. A refusal keeps nothing. A
 * document of unknown kind is kept on the file as "Needs a person" and nothing is guessed. Without
 * a file, a purchase contract makes one and any other document waits ("deferred"). The bytes are
 * used for this call only.
 */
export async function dropPdf(rt: DemoRuntime, actor: User, input: DropInput): Promise<DropResult> {
  try {
    const no = denied(rt, actor, input.fileId);
    if (no !== null) return refused(no);
    if (input.bytes.byteLength === 0) return refused(NO_FILE_MESSAGE);
    if (input.bytes.byteLength > INTAKE_MAX_BYTES) return refused(DROP_TOO_BIG_MESSAGE);
    if (!looksLikePdf(input.bytes)) {
      return refused(notReadYetProblem(input.fileName) ?? NOT_PDF_MESSAGE);
    }
    if (rt.mode !== "live") return refused(DROP_LIVE_OFF_MESSAGE);
    const prepared = await preparePdf(rt, input);
    if (!prepared.ok) {
      return refused(
        TOO_LARGE.has(prepared.message)
          ? `${prepared.message} Split it into smaller PDFs, then drop it again.`
          : prepared.message,
      );
    }
    const dropped = await dropDocument(rt.ctx, actor, rt.transport, input.fileId, {
      fileName: cleanFileName(input.fileName),
      pages: prepared.pages,
      scanPages: prepared.scanPages,
      ...(prepared.hold === undefined ? {} : { hold: prepared.hold }),
    });
    if (!dropped.ok) return refused(dropped.reason);
    const outcome = dropped.value;
    if (outcome.outcome === "deferred") {
      return { status: "deferred", message: "No file yet, so it is waiting for one." };
    }
    const made = outcome.created ? { created: true } : {};
    if (outcome.outcome === "needs-person") {
      return {
        status: "needs-person",
        message: `Needs a person. ${outcome.reason}`,
        fileId: outcome.fileId,
        ...made,
      };
    }
    const found = readCounts(rt.ctx, outcome.documentId);
    return {
      status: "read",
      message: `Read as ${found.label}: ${found.accepted} of ${found.total} values accepted, the rest wait for you.${outcome.resale === null ? "" : ` Resale package: ${outcome.resale}`}`,
      fileId: outcome.fileId,
      ...made,
    };
  } catch {
    return refused(UNEXPECTED_MESSAGE);
  }
}

/** A person gives only the address of a stack with no contract. Everything else stays unknown. */
export function openFileFromAddressNow(
  rt: DemoRuntime,
  actor: User,
  address: string,
): { ok: boolean; message: string; fileId?: string } {
  const opened = openFileFromAddress(rt.ctx, actor, address);
  return opened.ok
    ? { ok: true, message: "The file is open.", fileId: opened.value.fileId }
    : { ok: false, message: opened.reason };
}

/** One click: a contact a document named is saved as this person's entry. */
export function confirmContactNow(
  rt: DemoRuntime,
  actor: User,
  input: { fileId: string; key: string; email: string },
): ActionResult {
  const saved = confirmSuggestion(rt.ctx, actor, input.fileId, input.key, input.email);
  if (saved.ok) return { ok: true, message: "Saved. The contact is on the file." };
  return { ok: false, message: Object.values(saved.problems)[0] ?? saved.reason };
}
