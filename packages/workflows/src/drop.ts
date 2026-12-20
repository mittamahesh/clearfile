import {
  type DocumentKind as AiKind,
  classifyDocumentKind,
  type DocumentInput,
  type ModelTransport,
  pagesMention,
} from "@clearfile/ai";
import { ok, type Result, refuse, type User } from "@clearfile/core";
import { openNewFile } from "./new-file";
import { processDocument, uncheckedMessage } from "./process-document";
import { READ_FAILED_MESSAGE } from "./read-new-file";
import { readResale } from "./resale";
import type { WorkflowContext } from "./state";
import { addUnknownPdf, addUploadedPdf, flagNeedsPerson, holdForPerson } from "./uploads";

/** Said on a document the assistant could not place. It is fixed words: a document never writes them. */
export const UNKNOWN_KIND_MESSAGE =
  "The assistant could not tell what kind of document this is, so nothing was read. A person must look at it.";

export type DropSource = {
  fileName: string;
  /** One array of text lines per page. */
  pages: string[][];
  /** Pages (from 1) a model transcribed from a picture: nothing quoted from them is accepted. */
  scanPages?: number[];
  /** Set when a person must handle this document and no model will read it. */
  hold?: string;
};

export type DropOutcome =
  | {
      /** The kind was found and the document was read three times. */
      outcome: "read";
      fileId: string;
      documentId: string;
      kind: AiKind;
      /** True when this document made the file (a purchase contract, with no file to put it on). */
      created: boolean;
      /** What the resale reader said, for a document that is an HOA resale package. */
      resale: string | null;
    }
  | {
      /** The document is on the file and waits for a person: unknown kind, held, or no answer. */
      outcome: "needs-person";
      fileId: string;
      documentId: string;
      reason: string;
      created: boolean;
    }
  | {
      /**
       * There is no file yet and this is not a contract, so nothing was kept and nothing was read.
       * The caller sends it again once a file exists.
       */
      outcome: "deferred";
    };

/** What a Texas resale package prints: the form's title, and its form number in the page footer. */
const RESALE_TITLES = ["resale certificate", "subdivision information"];
const RESALE_FORM_NUMBER = "TREC NO. 37-5";

/**
 * The Texas resale certificate with its attachments: three pages or more that print its title, or
 * two pages or more that print its form number. This is a plain-text cue, never a model's say-so,
 * and it only adds a second read. Spacing is ignored, so a text layer with its letters pulled
 * apart ("S u b d ivis io n") counts.
 */
export function looksLikeResalePackage(pages: readonly (readonly string[])[]): boolean {
  const printed = pages.map((lines) => ({ lines }));
  const titled = pages.length >= 3 && RESALE_TITLES.some((cue) => pagesMention(printed, cue));
  return titled || (pages.length >= 2 && pagesMention(printed, RESALE_FORM_NUMBER));
}

async function findKind(
  source: DropSource,
  transport: ModelTransport,
): Promise<{ kind: AiKind | null; reason: string }> {
  if (source.hold !== undefined) return { kind: null, reason: source.hold };
  const scans = source.scanPages ?? [];
  const input: DocumentInput = {
    id: "drop",
    kind: "purchase-contract",
    pages: source.pages.map((lines, index) => ({
      page: index + 1,
      lines,
      ...(scans.includes(index + 1) ? { source: "scan" as const } : {}),
    })),
  };
  const check = await classifyDocumentKind(input, transport);
  if (!check.ok) return { kind: null, reason: uncheckedMessage(check.failure) };
  return check.kind === "other"
    ? { kind: null, reason: UNKNOWN_KIND_MESSAGE }
    : { kind: check.kind, reason: "" };
}

/**
 * One document of a dropped stack. The assistant first says what kind it is. A kind it knows is read
 * with that kind's reader, three times, and checked like any other document (so its requirement
 * ticks only when every value is proven). A kind it does not know is kept on the file as "Needs a
 * person" and nothing is read or guessed.
 *
 * With no file yet, a purchase contract makes the file (address, buyer, seller, price and closing
 * date come from what the reads prove; the rest stays unknown). Any other document is "deferred":
 * nothing is kept, so the caller can send it again once a file exists. Nothing is sent to anyone.
 */
export async function dropDocument(
  ctx: WorkflowContext,
  actor: User,
  transport: ModelTransport,
  fileId: string | null,
  source: DropSource,
): Promise<Result<DropOutcome>> {
  const found = await findKind(source, transport);
  let target = fileId;
  let created = false;
  if (target === null) {
    if (found.kind !== "purchase-contract") return ok({ outcome: "deferred" });
    const opened = openNewFile(ctx, actor, {
      address: null,
      parties: [],
      closingDate: null,
      origin: `reading ${source.fileName}`,
    });
    if (!opened.ok) return refuse(opened.reason);
    target = opened.value.fileId;
    created = true;
  }
  if (found.kind === null) {
    const added = addUnknownPdf(ctx, actor, {
      fileId: target,
      fileName: source.fileName,
      pageCount: source.pages.length,
      reason: found.reason,
    });
    return added.ok
      ? ok({
          outcome: "needs-person",
          fileId: target,
          documentId: added.value.documentId,
          reason: found.reason,
          created,
        })
      : refuse(added.reason);
  }
  const added = addUploadedPdf(ctx, actor, {
    fileId: target,
    aiKind: found.kind,
    fileName: source.fileName,
    pages: source.pages,
    dropped: true,
    ...(source.scanPages === undefined ? {} : { scanPages: source.scanPages }),
  });
  if (!added.ok) return refuse(added.reason);
  const documentId = added.value.documentId;
  const read = await processDocument(ctx, documentId, transport);
  if (!read.ok) {
    holdForPerson(ctx, documentId, read.reason);
    return ok({
      outcome: "needs-person",
      fileId: target,
      documentId,
      reason: read.reason,
      created,
    });
  }
  if (read.value.reads.every((outcome) => !outcome.ok)) {
    flagNeedsPerson(ctx, documentId, READ_FAILED_MESSAGE);
    return ok({
      outcome: "needs-person",
      fileId: target,
      documentId,
      reason: READ_FAILED_MESSAGE,
      created,
    });
  }
  const resale =
    found.kind === "hoa-statement" && looksLikeResalePackage(source.pages)
      ? await readResale(ctx, actor, transport, target, {
          fileName: source.fileName,
          pages: source.pages,
          ...(source.scanPages === undefined ? {} : { scanPages: source.scanPages }),
        })
      : null;
  return ok({
    outcome: "read",
    fileId: target,
    documentId,
    kind: found.kind,
    created,
    resale: resale === null ? null : resale.ok ? resale.value.message : resale.reason,
  });
}
