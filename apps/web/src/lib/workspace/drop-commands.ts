import {
  bundleQuestion,
  type DocumentPage,
  isOffer,
  MAX_BUNDLE_PARTS,
  pageRanges,
  planBundle,
} from "@clearfile/ai";
import { can, type User } from "@clearfile/core";
import {
  confirmSuggestion,
  type DemoRuntime,
  type DropOutcome,
  dropDocument,
  openFileFromAddress,
} from "@clearfile/workflows";
import { DAILY_LIMIT_MESSAGE, reserveAiUpload } from "../auth/spend-limit";
import { notReadYetProblem } from "../intake-flow";
import { INTAKE_MAX_BYTES } from "../intake-limits";
import type { ActionResult } from "./commands";
import { readCounts } from "./drop-model";
import {
  BAD_PARTS_MESSAGE,
  type BundleChoice,
  DROP_TOO_BIG_MESSAGE,
  parseBundleChoice,
} from "./drop-plan";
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
  /**
   * What the browser says to do with a PDF that holds several documents: "" (not asked yet), "whole",
   * or the page groups to read, each as its own document. It is checked against the PDF's pages.
   */
  choice?: string;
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

/** What one document's outcome says on the drop zone. */
function describe(rt: DemoRuntime, outcome: DropOutcome): DropResult {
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
}

type Prepared = { pages: string[][]; scanPages: number[]; hold?: string };

/** The text of some pages of a PDF, renumbered from 1, and which of them were scans. */
function partOf(prepared: Prepared, pages: readonly number[]) {
  return {
    pages: pages.map((page) => prepared.pages[page - 1] ?? []),
    scanPages: pages.flatMap((page, index) =>
      prepared.scanPages.includes(page) ? [index + 1] : [],
    ),
  };
}

/**
 * Reads each group of pages as its own document. The first group uses the attempt this request
 * already counted; every other group is counted on its own, before its first model call, so the
 * daily limits count documents and not PDFs. A group the limit stops is not read and says so.
 * Groups that find no file to land on (no purchase contract yet) are handed back to be sent again.
 */
async function readParts(
  rt: DemoRuntime,
  actor: User,
  input: DropInput,
  prepared: Prepared,
  groups: readonly number[][],
): Promise<DropResult> {
  const name = cleanFileName(input.fileName);
  let fileId = input.fileId;
  let created = false;
  const lines: { text: string; status: DropResult["status"] }[] = groups.map(() => ({
    text: "",
    status: "refused",
  }));
  let waiting = groups.map((_, index) => index);
  for (let pass = 0; pass < 2 && waiting.length > 0; pass++) {
    if (pass === 1 && fileId === null) break;
    const next: number[] = [];
    for (const index of waiting) {
      const pages = groups[index] ?? [];
      const label = `${name} (${pageRanges(pages)})`;
      // The first group of the request rides on the attempt preparePdf counted.
      const counted = pass === 0 && index === 0;
      if (!counted && !reserveAiUpload(input.person ?? null, Date.now(), process.env)) {
        lines[index] = { text: `${label}: ${DAILY_LIMIT_MESSAGE}`, status: "refused" };
        continue;
      }
      const part = partOf(prepared, pages);
      const dropped = await dropDocument(rt.ctx, actor, rt.transport, fileId, {
        fileName: label,
        pages: part.pages,
        scanPages: part.scanPages,
      });
      if (!dropped.ok) {
        lines[index] = { text: `${label}: ${dropped.reason}`, status: "refused" };
        continue;
      }
      if (dropped.value.outcome === "deferred") {
        lines[index] = { text: `${label}: waiting for a file to put it on.`, status: "deferred" };
        next.push(index);
        continue;
      }
      const result = describe(rt, dropped.value);
      if (fileId === null && result.fileId !== undefined) {
        fileId = result.fileId;
        created = result.created === true;
      }
      lines[index] = { text: `${label}: ${result.message}`, status: result.status };
    }
    waiting = next;
  }
  const status = (wanted: DropResult["status"]) => lines.some((line) => line.status === wanted);
  const overall: DropResult["status"] = status("deferred")
    ? "deferred"
    : status("needs-person")
      ? "needs-person"
      : status("read")
        ? "read"
        : "refused";
  const read = lines.filter((line) => line.status === "read").length;
  return {
    status: overall,
    message: `Read as ${groups.length} documents: ${read} read, ${groups.length - read} not read or waiting.`,
    details: lines.map((line) => line.text),
    ...(fileId === null ? {} : { fileId }),
    ...(created ? { created: true } : {}),
    ...(overall === "deferred" ? { remaining: waiting.map((index) => groups[index] ?? []) } : {}),
  };
}

/**
 * One PDF of a dropped stack. Every limit is checked before the file is parsed (role, size, the PDF
 * signature, live AI, pages, scans, the daily AI limit). Then, if it has several pages, the assistant
 * says where separate documents seem to start and, when it finds two or more, the PDF is offered
 * back to the person with nothing read: they choose, and their choice comes back as page groups.
 * Otherwise the assistant says what kind of document it is and the reader for that kind reads it. A
 * refusal keeps nothing. A document of unknown kind is kept on the file as "Needs a person" and
 * nothing is guessed. Without a file, a purchase contract makes one and any other document waits
 * ("deferred"). The bytes are used for this call only.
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
    const choice: BundleChoice | null | "bad" = parseBundleChoice(
      input.choice ?? "",
      prepared.pages.length,
      MAX_BUNDLE_PARTS,
    );
    if (choice === "bad") return refused(BAD_PARTS_MESSAGE);
    if (Array.isArray(choice) && prepared.hold === undefined) {
      return readParts(rt, actor, input, prepared, choice);
    }
    if (choice === null && prepared.hold === undefined && prepared.scanPages.length === 0) {
      const pages: DocumentPage[] = prepared.pages.map((lines, index) => ({
        page: index + 1,
        lines,
      }));
      // A failed look, or an answer that finds one document, simply reads the PDF as one document.
      const plan = await planBundle(pages, rt.transport);
      if (plan.ok && isOffer(plan.plan)) {
        return {
          status: "offer",
          message: bundleQuestion(plan.plan),
          offer: {
            pageCount: pages.length,
            parts: plan.plan.parts.map((part) => ({ label: part.label, pages: part.pages })),
          },
        };
      }
    }
    const dropped = await dropDocument(rt.ctx, actor, rt.transport, input.fileId, {
      fileName: cleanFileName(input.fileName),
      pages: prepared.pages,
      scanPages: prepared.scanPages,
      ...(prepared.hold === undefined ? {} : { hold: prepared.hold }),
    });
    return dropped.ok ? describe(rt, dropped.value) : refused(dropped.reason);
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
