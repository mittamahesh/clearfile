import { can, type User } from "@clearfile/core";
import { pdfToPages } from "@clearfile/docs";
import { buildSampleFile, type SampleFileSet } from "@clearfile/fixtures";
import {
  createSampleFile,
  type DemoRuntime,
  removeSampleFile,
  SAMPLE_LABEL,
} from "@clearfile/workflows";
import type { ActionResult } from "./commands";
import type { StartResult } from "./new-file-read";
import { textPdf } from "./sample-pdf";
import { UNEXPECTED_MESSAGE } from "./upload-prepare";

const refused = (message: string): StartResult => ({ ok: false, message });

/** The sample page for page, as the text layer of a real PDF made from it. */
async function throughPdf(pages: readonly (readonly string[])[]): Promise<string[][]> {
  const read = await pdfToPages(await textPdf(pages), { maxBytes: 1_000_000, maxPages: 30 });
  if (read.needsOcr || read.pages.length !== pages.length) throw new Error("not a text PDF");
  return read.pages.map((page) => [...page.lines]);
}

/**
 * The sample set with every document made into a real text-layer PDF and read back with the same
 * PDF reader an upload uses, so what the recorded answers quote is what that reader prints.
 */
async function samplePdfSet(today: string): Promise<SampleFileSet> {
  const set = buildSampleFile(today);
  const documents = await Promise.all(
    set.documents.map(async (doc) => ({ ...doc, pages: await throughPdf(doc.pages) })),
  );
  const pages = await throughPdf(set.resale.package.pages);
  return {
    ...set,
    documents,
    resale: { ...set.resale, package: { ...set.resale.package, pages } },
  };
}

/**
 * "Try a sample file": opens the made-up resale purchase in this office. It is read from recorded
 * answers whatever the AI mode is, so it is free, the same every time, and never counted against
 * the daily AI limit. The workspace's own model is not used. Asking twice gives the same file.
 */
export async function trySampleFile(rt: DemoRuntime, actor: User): Promise<StartResult> {
  try {
    const resource = { tenantId: rt.ctx.tenantId };
    if (!can(actor, "file:create", resource) || !can(actor, "document:upload", resource)) {
      return refused(`A ${actor.role} cannot start a file.`);
    }
    // The office's own idea of "today", so the closing date is a few days away whenever this is pressed.
    const set = await samplePdfSet(rt.ctx.deps.now().slice(0, 10));
    const made = await createSampleFile(rt.ctx, actor, set);
    if (!made.ok) return refused(made.reason);
    const { fileId, created } = made.value;
    return {
      ok: true,
      fileId,
      message: created
        ? `${SAMPLE_LABEL} is open. Everything in it is made up, and no AI was used.`
        : `${SAMPLE_LABEL} is already here.`,
    };
  } catch {
    return refused(UNEXPECTED_MESSAGE);
  }
}

/** Removes the sample file with its documents. Any other file is refused. */
export function removeSample(rt: DemoRuntime, actor: User, fileId: string): ActionResult {
  const removed = removeSampleFile(rt.ctx, actor, fileId);
  return removed.ok ? { ok: true, message: removed.value } : { ok: false, message: removed.reason };
}
