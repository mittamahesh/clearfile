import { can, type User } from "@clearfile/core";
import {
  type DemoRuntime,
  demoResalePackage,
  enterResaleValue,
  readResale,
} from "@clearfile/workflows";
import { intakeSizeProblem } from "../intake-limits";
import type { ActionResult } from "./commands";
import { RESALE_TOO_BIG_MESSAGE, SPLIT_HINT } from "./resale-rules";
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

export const RESALE_LIVE_OFF_MESSAGE = `${LIVE_OFF_MESSAGE} Try the sample resale package.`;
export const DEMO_ONLY_RESALE_MESSAGE =
  "The sample package is for the demo. It is not available in a live workspace.";

const refused = (message: string): ActionResult => ({ ok: false, message });

/** The messages that mean "too big", given the same plain hint, because a person can act on it. */
const TOO_LARGE = new Set([TOO_BIG_MESSAGE, TOO_MANY_PAGES_MESSAGE, TOO_MANY_SCANS_MESSAGE]);

function denied(rt: DemoRuntime, actor: User, fileId: string): ActionResult | null {
  if (!can(actor, "document:upload", { tenantId: rt.ctx.tenantId, fileId })) {
    return refused(`A ${ROLE_LABEL[actor.role].toLowerCase()} cannot upload documents.`);
  }
  return rt.ctx.store.files.get(rt.ctx.tenantId, fileId) === undefined
    ? refused("That file was not found.")
    : null;
}

/**
 * A person uploads a resale package on a file. The size limit (4 MB, as on New file) is checked
 * before the bytes are parsed, then the existing PDF checks run: the page limit, the scan limit,
 * the daily AI limit. A package that is too large is refused in plain words and nothing is kept.
 * The text layer is read first, pictures are made only for pages with no text, and the package is
 * read twice. The bytes are used for this call only.
 */
export async function uploadResalePackage(
  rt: DemoRuntime,
  actor: User,
  input: { fileId: string; fileName: string; bytes: Uint8Array; person?: string | null },
): Promise<ActionResult> {
  try {
    const no = denied(rt, actor, input.fileId);
    if (no !== null) return no;
    if (input.bytes.byteLength === 0) return refused(NO_FILE_MESSAGE);
    if (intakeSizeProblem(input.bytes.byteLength) !== null) return refused(RESALE_TOO_BIG_MESSAGE);
    if (!looksLikePdf(input.bytes)) return refused(NOT_PDF_MESSAGE);
    if (rt.mode !== "live") return refused(RESALE_LIVE_OFF_MESSAGE);
    const prepared = await preparePdf(rt, input);
    if (!prepared.ok) {
      return refused(
        TOO_LARGE.has(prepared.message) ? `${prepared.message} ${SPLIT_HINT}` : prepared.message,
      );
    }
    if (prepared.hold !== undefined) return refused(`${prepared.hold} ${SPLIT_HINT}`);
    const read = await readResale(rt.ctx, actor, rt.transport, input.fileId, {
      fileName: cleanFileName(input.fileName),
      pages: prepared.pages,
      scanPages: prepared.scanPages,
    });
    return read.ok ? { ok: true, message: read.value.message } : refused(read.reason);
  } catch {
    return refused(UNEXPECTED_MESSAGE);
  }
}

/** The demo reads its made-up package through recorded answers: the same code, no model call. */
export async function readSampleResale(
  rt: DemoRuntime,
  actor: User,
  fileId: string,
): Promise<ActionResult> {
  if (rt.workspace === "live") return refused(DEMO_ONLY_RESALE_MESSAGE);
  const no = denied(rt, actor, fileId);
  if (no !== null) return no;
  const read = await readResale(rt.ctx, actor, rt.transport, fileId, demoResalePackage());
  return read.ok ? { ok: true, message: read.value.message } : refused(read.reason);
}

/** A person types or chooses a value in the package. A note says why. It goes on the audit trail. */
export function enterResaleEntry(
  rt: DemoRuntime,
  actor: User,
  input: { fileId: string; path: string; value: string; note: string },
): ActionResult {
  const saved = enterResaleValue(rt.ctx, actor, input);
  return saved.ok
    ? { ok: true, message: "Saved. The value is yours now, with your note on the audit trail." }
    : refused(saved.reason);
}
