import { can, type User } from "@clearfile/core";
import { createFileFromContract, type DemoRuntime } from "@clearfile/workflows";
import { DAILY_LIMIT_MESSAGE, reserveAiUpload } from "../auth/spend-limit";
import { notReadYetProblem } from "../intake-flow";
import { INTAKE_TOO_BIG_MESSAGE, intakeSizeProblem } from "../intake-limits";
import { ROLE_LABEL } from "./team";
import {
  cleanFileName,
  looksLikePdf,
  NO_FILE_MESSAGE,
  preparePdf,
  UNEXPECTED_MESSAGE,
} from "./upload-prepare";
import { LIVE_OFF_MESSAGE, MAX_UPLOAD_PAGES } from "./upload-rules";

/** What New file says after a contract was given to it. The file exists whenever `fileId` is set. */
export type StartResult = { ok: boolean; message: string; fileId?: string };

export const NEW_FILE_LIVE_OFF_MESSAGE = `${LIVE_OFF_MESSAGE} Try the sample contract, or type the details.`;
export const PASTE_TOO_SHORT_MESSAGE =
  "That is too short to be a contract. Paste more of the text.";
export const PASTE_TOO_LONG_MESSAGE =
  "That text is too long to read here. Paste the part with the deal details.";
/** The most characters of pasted text one read takes. */
export const MAX_PASTE_CHARS = 200_000;
const MIN_PASTE_CHARS = 40;
export const PASTED_NAME = "Pasted text";

const refused = (message: string): StartResult => ({ ok: false, message });

/**
 * Pasted text as pages of lines. A form feed starts a new page (a copy from a PDF viewer often
 * has them); otherwise it is one page. Blank lines and control characters are dropped, so the
 * quote of a value is always a plain printed line.
 */
export function pasteToPages(text: string): string[][] {
  return text
    .split("\f")
    .map((page) =>
      page
        .split(/\r\n|\r|\n/)
        .map((line) =>
          [...line]
            .map((ch) => (ch < " " && ch !== "\t" ? " " : ch))
            .join("")
            .replace(/\s+/g, " ")
            .trim(),
        )
        .filter((line) => line !== ""),
    )
    .filter((lines) => lines.length > 0);
}

function notAllowed(rt: DemoRuntime, actor: User): StartResult | null {
  return can(actor, "file:create", { tenantId: rt.ctx.tenantId })
    ? null
    : refused(`A ${ROLE_LABEL[actor.role].toLowerCase()} cannot start a file.`);
}

const notPdfMessage = (fileName: string): string =>
  notReadYetProblem(fileName) ??
  "Only PDF files can be read. This file is not a PDF, so it was not read.";

/**
 * New file from a PDF a person dropped. Every check that can turn it away runs before a file is
 * opened, so a refusal leaves nothing behind. Once it is read (or could not be), the new file and the
 * document are kept, and the message says what happened. The bytes are used for this call only.
 */
export async function startFileFromUpload(
  rt: DemoRuntime,
  actor: User,
  input: { fileName: string; bytes: Uint8Array; person?: string | null },
): Promise<StartResult> {
  try {
    const denied = notAllowed(rt, actor);
    if (denied !== null) return denied;
    if (input.bytes.byteLength === 0) return refused(NO_FILE_MESSAGE);
    if (intakeSizeProblem(input.bytes.byteLength) !== null) return refused(INTAKE_TOO_BIG_MESSAGE);
    // What the file holds decides, never its name. A name only picks the plain explanation.
    if (!looksLikePdf(input.bytes)) return refused(notPdfMessage(input.fileName));
    if (rt.mode !== "live") return refused(NEW_FILE_LIVE_OFF_MESSAGE);
    const prepared = await preparePdf(rt, input, "purchase-contract");
    if (!prepared.ok) return refused(prepared.message);
    const made = await createFileFromContract(rt.ctx, actor, rt.transport, {
      fileName: cleanFileName(input.fileName),
      pages: prepared.pages,
      scanPages: prepared.scanPages,
      ...(prepared.hold === undefined ? {} : { hold: prepared.hold }),
    });
    return made.ok
      ? { ok: true, message: made.value.message, fileId: made.value.fileId }
      : refused(made.reason);
  } catch {
    return refused(UNEXPECTED_MESSAGE);
  }
}

/** New file from pasted contract text. It is checked, counted against the daily limit, and read. */
export async function startFileFromText(
  rt: DemoRuntime,
  actor: User,
  input: { text: string; person?: string | null },
): Promise<StartResult> {
  try {
    const denied = notAllowed(rt, actor);
    if (denied !== null) return denied;
    if (input.text.trim().length < MIN_PASTE_CHARS) return refused(PASTE_TOO_SHORT_MESSAGE);
    if (input.text.length > MAX_PASTE_CHARS) return refused(PASTE_TOO_LONG_MESSAGE);
    if (rt.mode !== "live") return refused(NEW_FILE_LIVE_OFF_MESSAGE);
    const pages = pasteToPages(input.text);
    if (pages.length === 0 || pages.length > MAX_UPLOAD_PAGES) {
      return refused(PASTE_TOO_LONG_MESSAGE);
    }
    if (!reserveAiUpload(input.person ?? null, Date.now(), process.env)) {
      return refused(DAILY_LIMIT_MESSAGE);
    }
    const made = await createFileFromContract(rt.ctx, actor, rt.transport, {
      fileName: PASTED_NAME,
      pages,
    });
    return made.ok
      ? { ok: true, message: made.value.message, fileId: made.value.fileId }
      : refused(made.reason);
  } catch {
    return refused(UNEXPECTED_MESSAGE);
  }
}
