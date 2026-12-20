import {
  buildReadRequest,
  buildResaleRequest,
  DEFAULT_READ_VARIANTS,
  RESALE_VARIANTS,
  RecordedTransport,
} from "@clearfile/ai";
import { can, ok, type Result, refuse, type User } from "@clearfile/core";
import {
  type DocumentFixture,
  resalePackageAnswer,
  SAMPLE_ORDER_PREFIX,
  type SampleDocument,
  type SampleFileSet,
} from "@clearfile/fixtures";
import { recordReads } from "./demo-recordings";
import { startFile } from "./intake";
import { openNewFile } from "./new-file";
import { processDocument } from "./process-document";
import { syncQueue } from "./queue-sync";
import { RESALE_PACKAGE_ID, readResale } from "./resale";
import { instructionsFor, type WorkflowContext } from "./state";
import { addUploadedPdf } from "./uploads";

/** What a person sees beside the sample file, wherever it is shown. */
export const SAMPLE_LABEL = "Sample file (synthetic)";

/** True for the sample file. It is known by its order number, which nothing else can have. */
export function isSampleFile(ctx: WorkflowContext, fileId: string): boolean {
  return ctx.ledger.facts[fileId]?.orderNumber.startsWith(SAMPLE_ORDER_PREFIX) === true;
}

/** The id of the sample file in this office, or null when there is none. */
export function findSampleFile(ctx: WorkflowContext): string | null {
  return ctx.store.files.list(ctx.tenantId).find((file) => isSampleFile(ctx, file.id))?.id ?? null;
}

/**
 * The recorded answer for one document: what a careful reader copies from the printed lines. It is
 * keyed by the exact request the reader sends, which names the document, so it is recorded once the
 * document has its id. Documents with no hand-written answer use the line labels the demo uses.
 */
function recordAnswers(transport: RecordedTransport, id: string, doc: SampleDocument): void {
  const pages = doc.pages.map((lines, index) => ({ page: index + 1, lines }));
  if (doc.gold === undefined) {
    const fixture: DocumentFixture = { id, fileId: null, kind: doc.kind, title: doc.key, pages };
    recordReads(transport, fixture);
    return;
  }
  const answer = JSON.stringify({ fields: doc.gold });
  for (const variant of DEFAULT_READ_VARIANTS) {
    transport.record(buildReadRequest({ id, kind: doc.kind, pages }, variant), answer);
  }
}

async function readOne(
  ctx: WorkflowContext,
  actor: User,
  transport: RecordedTransport,
  fileId: string,
  doc: SampleDocument,
): Promise<Result<string>> {
  const added = addUploadedPdf(ctx, actor, {
    fileId,
    aiKind: doc.kind,
    fileName: doc.fileName,
    pages: doc.pages,
  });
  if (!added.ok) return refuse(added.reason);
  recordAnswers(transport, added.value.documentId, doc);
  const read = await processDocument(ctx, added.value.documentId, transport);
  return read.ok ? ok(added.value.documentId) : refuse(read.reason);
}

/** The made-up resale package, read twice from recorded answers like every other document. */
async function readSampleResale(
  ctx: WorkflowContext,
  actor: User,
  transport: RecordedTransport,
  fileId: string,
  set: SampleFileSet,
): Promise<Result<string>> {
  const { fileName, package: made, options } = set.resale;
  const input = {
    id: RESALE_PACKAGE_ID,
    pages: made.pages.map((lines, index) => ({ page: index + 1, lines })),
  };
  const answer = JSON.stringify(resalePackageAnswer(made, options));
  for (const variant of RESALE_VARIANTS) {
    transport.record(buildResaleRequest(input, variant), answer);
  }
  const read = await readResale(ctx, actor, transport, fileId, { fileName, pages: made.pages });
  return read.ok ? ok(fileName) : refuse(read.reason);
}

/**
 * The order the sample file came from: the lender and the number kept for call-backs, what the order
 * expected the payoff to be, and the wire instructions a person verified earlier. They are set the
 * way a seeded file's are, not read from any document.
 */
function setUpOrder(ctx: WorkflowContext, actor: User, fileId: string, set: SampleFileSet): void {
  const file = ctx.store.files.get(ctx.tenantId, fileId);
  const facts = ctx.ledger.facts[fileId];
  if (file === undefined || facts === undefined) return;
  const { order } = set;
  const at = ctx.deps.now();
  ctx.store.files.put(ctx.tenantId, {
    ...file,
    parties: [
      ...file.parties,
      {
        role: "payoffLender",
        name: order.lenderName,
        phone: order.lenderPhone,
        phoneEnteredBy: actor.id,
        phoneEnteredAt: at,
        phoneSource: "the sample order (synthetic)",
      },
    ],
  });
  Object.assign(facts, {
    orderNumber: order.orderNumber,
    lenderName: order.lenderName,
    loanNumber: order.loanNumber,
    payoffEstimateCents: order.payoffEstimateCents,
    loanPrincipalCents: order.loanPrincipalCents,
    rateThousandthsPercent: order.rateThousandthsPercent,
    payoffEnteredBy: { userId: actor.id, at },
  });
  instructionsFor(ctx, fileId).verified = { ...set.verifiedWire };
}

/** Reads every document of the sample onto the open file. Returns why it failed, or null. */
async function buildSample(
  ctx: WorkflowContext,
  actor: User,
  fileId: string,
  set: SampleFileSet,
): Promise<string | null> {
  const transport = new RecordedTransport();
  const [contract, ...others] = set.documents;
  if (contract === undefined) return "The sample has no contract";
  const first = await readOne(ctx, actor, transport, fileId, contract);
  if (!first.ok) return first.reason;
  setUpOrder(ctx, actor, fileId, set);
  const started = startFile(ctx, actor, fileId);
  if (!started.ok) return started.reason;
  for (const doc of others) {
    const next = await readOne(ctx, actor, transport, fileId, doc);
    if (!next.ok) return next.reason;
  }
  const resale = await readSampleResale(ctx, actor, transport, fileId, set);
  return resale.ok ? null : resale.reason;
}

/**
 * Opens the sample file in this office: one made-up resale purchase with its documents read from
 * recorded answers, so a new office can see flags, a late requirement and a held wire. No model is
 * called, nothing is counted against any AI limit, and nothing is sent. The documents go through the
 * same steps as any other: stored, read three times, quotes checked, checks run, the money gate asked.
 * If the sample is already here, that one is returned and nothing is added. If a step fails, the
 * half-made file is taken away again.
 */
export async function createSampleFile(
  ctx: WorkflowContext,
  actor: User,
  set: SampleFileSet,
): Promise<Result<{ fileId: string; created: boolean }>> {
  const resource = { tenantId: ctx.tenantId };
  if (!can(actor, "file:create", resource) || !can(actor, "document:upload", resource)) {
    return refuse(`A ${actor.role} cannot start a file`);
  }
  const existing = findSampleFile(ctx);
  if (existing !== null) return ok({ fileId: existing, created: false });
  const opened = openNewFile(ctx, actor, {
    address: null,
    parties: [],
    closingDate: null,
    origin: SAMPLE_LABEL,
  });
  if (!opened.ok) return refuse(opened.reason);
  const { fileId } = opened.value;
  const facts = ctx.ledger.facts[fileId];
  if (facts !== undefined) facts.orderNumber = set.order.orderNumber;
  const why = await buildSample(ctx, actor, fileId, set);
  if (why !== null) {
    removeData(ctx, fileId);
    return refuse(why);
  }
  ctx.audit.record({
    tenantId: ctx.tenantId,
    actorId: actor.id,
    action: "sample.created",
    subject: { type: "file", id: fileId },
    before: null,
    after: `${SAMPLE_LABEL}: ${set.documents.length} documents and a resale package, read from recorded answers`,
  });
  syncQueue(ctx);
  return ok({ fileId, created: true });
}

/** Takes everything the file holds out of the workspace. The audit trail is never touched. */
function removeData(ctx: WorkflowContext, fileId: string): void {
  const tenant = ctx.tenantId;
  const { store, ledger } = ctx;
  const own = (key: string): boolean => key === fileId || key.startsWith(`${fileId}:`);
  for (const doc of store.documents.list(tenant).filter((d) => d.fileId === fileId)) {
    store.documents.delete(tenant, doc.id);
    delete ledger.readings[doc.id];
    delete ledger.docMeta[doc.id];
  }
  for (const flag of Object.values(ledger.flags).filter((f) => f.fileId === fileId)) {
    delete ledger.flags[flag.id];
  }
  for (const item of store.queueItems.list(tenant).filter((q) => q.fileId === fileId)) {
    store.queueItems.delete(tenant, item.id);
    delete ledger.resolvedQueue[item.id];
    delete ledger.assignments[item.id];
  }
  for (const draft of store.drafts.list(tenant).filter((d) => d.fileId === fileId)) {
    store.drafts.delete(tenant, draft.id);
    delete ledger.mail[draft.id];
  }
  for (const req of store.requirements.list(tenant).filter((r) => r.fileId === fileId)) {
    store.requirements.delete(tenant, req.id);
  }
  for (const key of Object.keys(ledger.chases).filter(own)) delete ledger.chases[key];
  delete ledger.facts[fileId];
  delete ledger.contacts[fileId];
  delete ledger.instructions[fileId];
  if (ledger.resale !== undefined) delete ledger.resale[fileId];
  delete ledger.trust.clientBalancesCents[fileId];
  store.files.delete(tenant, fileId);
}

/** Removes the sample file, and only the sample file. One person's click; nothing else is touched. */
export function removeSampleFile(
  ctx: WorkflowContext,
  actor: User,
  fileId: string,
): Result<string> {
  if (!can(actor, "file:create", { tenantId: ctx.tenantId })) {
    return refuse(`A ${actor.role} cannot remove a file`);
  }
  if (ctx.store.files.get(ctx.tenantId, fileId) === undefined) return refuse("File not found");
  if (!isSampleFile(ctx, fileId)) return refuse("Only the sample file can be removed this way");
  removeData(ctx, fileId);
  ctx.audit.record({
    tenantId: ctx.tenantId,
    actorId: actor.id,
    action: "sample.removed",
    subject: { type: "file", id: fileId },
    before: SAMPLE_LABEL,
    after: "removed with its documents",
  });
  syncQueue(ctx);
  return ok("The sample file was removed.");
}
