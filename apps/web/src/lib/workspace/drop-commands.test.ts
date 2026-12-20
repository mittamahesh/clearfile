import { createDemoRuntime, startFile } from "@clearfile/workflows";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DAILY_LIMIT_MESSAGE, resetSpendLedger } from "../auth/spend-limit";
import { INTAKE_MAX_BYTES } from "../intake-limits";
import {
  confirmContactNow,
  DROP_LIVE_OFF_MESSAGE,
  dropPdf,
  openFileFromAddressNow,
} from "./drop-commands";
import { buildDropSummary } from "./drop-model";
import { DROP_TOO_BIG_MESSAGE } from "./drop-plan";
import { type DropEntry, type DropResult, entryOf, runDrop } from "./drop-run";
import { CONTRACT_LINES, HOA_LINES, MENU_LINES, PAYOFF_LINES, STACK } from "./drop-stack";
import { liveRuntime, makePdf, StackTransport, TAX_BILL_LINES } from "./test-pdf";
import { UNEXPECTED_MESSAGE } from "./upload-prepare";
import { MAX_SCAN_PAGES } from "./upload-rules";

beforeEach(() => resetSpendLedger());
afterEach(() => {
  vi.unstubAllEnvs();
  resetSpendLedger();
});

type Doc = { name: string; bytes: Uint8Array };
const doc = async (name: string, lines: string[]): Promise<Doc> => ({
  name,
  bytes: await makePdf([lines]),
});

function setup() {
  const transport = new StackTransport(STACK);
  const rt = liveRuntime(transport);
  return { rt, transport, pat: rt.actAs("processor") };
}

/** Drops the files the way the browser does: one request each, in turn. */
async function dropStack(
  rt: ReturnType<typeof liveRuntime>,
  docs: Doc[],
  fileId: string | null = null,
) {
  const pat = rt.actAs("processor");
  const entries: DropEntry<Doc>[] = docs.map((d, i) =>
    entryOf(i, { name: d.name, size: d.bytes.byteLength }, d),
  );
  return runDrop(
    entries,
    fileId,
    async (d, target): Promise<DropResult> =>
      dropPdf(rt, pat, { fileId: target, fileName: d.name, bytes: d.bytes }),
    () => {},
  );
}

const FIVE = async (names: [string, string, string, string, string]): Promise<Doc[]> => [
  await doc(names[0], PAYOFF_LINES),
  await doc(names[1], HOA_LINES),
  await doc(names[2], TAX_BILL_LINES),
  await doc(names[3], MENU_LINES),
  await doc(names[4], CONTRACT_LINES),
];

describe("a stack of five dropped on New file", () => {
  it("makes the file from the contract, sorts and reads the rest, and ticks what is clear", async () => {
    const { rt, transport, pat } = setup();
    const run = await dropStack(
      rt,
      await FIVE(["payoff.pdf", "hoa.pdf", "tax.pdf", "menu.pdf", "purchase-contract.pdf"]),
    );
    expect(run.made).toBe(true);
    const fileId = run.fileId ?? "";
    expect(run.entries.map((e) => [e.name, e.state])).toEqual([
      ["payoff.pdf", "read"],
      ["hoa.pdf", "read"],
      ["tax.pdf", "read"],
      ["menu.pdf", "needs-person"],
      ["purchase-contract.pdf", "read"],
    ]);
    // The contract came first, so nothing waited: one type check per document, a read each for four.
    expect(transport.kindChecks).toBe(5);
    expect(transport.reads).toBe(4 * 3);
    // The file was made from the contract: every value with its quote and page.
    const file = rt.ctx.store.files.get(rt.ctx.tenantId, fileId);
    expect(file).toMatchObject({
      address: "14 Example Lane, Round Rock, TX 78664",
      state: "TX",
      stage: "intake",
      closingDate: "2027-01-29",
    });
    expect(file?.parties.map((p) => p.name)).toEqual(["Priya Natarajan", "Marguerite Oyelaran"]);
    // The summary says what each document is, and the unknown one goes to a person, never guessed.
    const summary = buildDropSummary(rt.ctx, fileId);
    expect(summary.rows.map((r) => [r.name, r.kind, r.headline])).toEqual([
      ["purchase-contract.pdf", "Purchase contract", "7 of 7 values read"],
      ["payoff.pdf", "Payoff letter", "7 of 7 values read"],
      ["hoa.pdf", "HOA statement", "4 of 4 values read"],
      ["tax.pdf", "Tax bill", "3 of 3 values read"],
      ["menu.pdf", null, "Needs a person"],
    ]);
    expect(summary.rows[4]?.note).toContain("could not tell what kind of document");
    // At intake nothing is ticked yet: what is clear says it will tick, the rest says why not.
    const ready = summary.checklist.filter((l) => l.state === "will-tick").map((l) => l.label);
    expect(ready).toEqual(["Fully signed purchase contract", "HOA payoff and status letter"]);
    expect(summary.checklist.find((l) => l.label === "Title commitment")).toMatchObject({
      state: "open",
      reason: "Nothing on file for this yet.",
    });
    expect(summary.notes.join(" ")).toContain("no payoff lender");
    // Starting the file ticks them, with the engine that always did.
    expect(startFile(rt.ctx, pat, fileId).ok).toBe(true);
    const ticked = rt.ctx.store.requirements
      .list(rt.ctx.tenantId)
      .filter((r) => r.fileId === fileId && r.status === "satisfied");
    expect(ticked.map((r) => [r.code, r.satisfiedByDocumentId !== undefined])).toEqual([
      ["purchase-contract", true],
      ["hoa-letter", true],
    ]);
    const after = buildDropSummary(rt.ctx, fileId);
    expect(after.checklist).toEqual([]);
    // The documents name two contacts. They are suggestions only, nothing is saved or sent.
    expect(after.suggestions.map((s) => [s.key, s.name])).toEqual([
      ["payoffLender", "Example Mortgage Servicing"],
      ["hoa", "Example Ridge Homeowners Association"],
    ]);
    expect(rt.ctx.ledger.contacts[fileId]).toEqual({});
    expect(rt.outbox.sent).toHaveLength(0);
  });

  it("also lands the stack when no name looks like a contract: the others wait, then follow", async () => {
    const { rt, transport } = setup();
    const run = await dropStack(rt, await FIVE(["a.pdf", "b.pdf", "c.pdf", "d.pdf", "e.pdf"]));
    expect(run.made).toBe(true);
    expect(run.entries.map((e) => e.state)).toEqual([
      "read",
      "read",
      "read",
      "needs-person",
      "read",
    ]);
    // The four documents before the contract were set aside after their type check, then sent again.
    expect(transport.kindChecks).toBe(5 + 4);
    expect(transport.reads).toBe(4 * 3);
    expect(buildDropSummary(rt.ctx, run.fileId ?? "").rows).toHaveLength(5);
  });

  it("keeps the whole stack waiting when there is no contract, then lands it on a typed address", async () => {
    const { rt, pat } = setup();
    const docs = (await FIVE(["a.pdf", "b.pdf", "c.pdf", "d.pdf", "e.pdf"])).slice(0, 4);
    const files = rt.ctx.store.files.list(rt.ctx.tenantId).length;
    const first = await dropStack(rt, docs);
    expect(first.fileId).toBeNull();
    expect(first.entries.map((e) => e.state)).toEqual([
      "deferred",
      "deferred",
      "deferred",
      "deferred",
    ]);
    expect(rt.ctx.store.files.list(rt.ctx.tenantId)).toHaveLength(files);
    const opened = openFileFromAddressNow(rt, pat, "14 Example Lane, Round Rock, TX 78664");
    expect(opened).toMatchObject({ ok: true, message: "The file is open." });
    const second = await dropStack(rt, docs, opened.fileId ?? "");
    expect(second.entries.map((e) => e.state)).toEqual(["read", "read", "read", "needs-person"]);
    expect(buildDropSummary(rt.ctx, opened.fileId ?? "").rows).toHaveLength(4);
  });
});

describe("dropPdf refuses before anything is read", () => {
  const input = async () => ({
    fileName: "a.pdf",
    bytes: await makePdf([HOA_LINES]),
    fileId: "file-123-maple",
  });

  it("turns away a person who may not upload or start a file, and a file that is not there", async () => {
    const { rt, transport } = setup();
    expect(await dropPdf(rt, rt.actAs("client"), await input())).toEqual({
      status: "refused",
      message: "A client cannot upload documents.",
    });
    expect(await dropPdf(rt, rt.actAs("client"), { ...(await input()), fileId: null })).toEqual({
      status: "refused",
      message: "A client cannot start a file.",
    });
    expect(
      await dropPdf(rt, rt.actAs("processor"), { ...(await input()), fileId: "file-nope" }),
    ).toMatchObject({
      message: "That file was not found.",
    });
    expect(transport.requests).toHaveLength(0);
  });

  it("turns away an empty file, a file over 4 MB, text with a PDF name and a Word file", async () => {
    const { rt, transport, pat } = setup();
    const ok = await input();
    expect((await dropPdf(rt, pat, { ...ok, bytes: new Uint8Array(0) })).message).toBe(
      "Choose a PDF to upload.",
    );
    const big = new Uint8Array(INTAKE_MAX_BYTES + 1);
    expect(await dropPdf(rt, pat, { ...ok, bytes: big })).toEqual({
      status: "refused",
      message: DROP_TOO_BIG_MESSAGE,
    });
    const text = new TextEncoder().encode("plain text with a PDF name");
    expect((await dropPdf(rt, pat, { ...ok, bytes: text })).message).toContain(
      "Only PDF files can be uploaded",
    );
    expect(
      (await dropPdf(rt, pat, { ...ok, bytes: text, fileName: "deal.docx" })).message,
    ).toContain("Word files are not read yet");
    expect(transport.requests).toHaveLength(0);
  });

  it("says live AI is off in recorded mode, and reads nothing", async () => {
    const rt = createDemoRuntime({ env: {} });
    const result = await dropPdf(rt, rt.actAs("processor"), await input());
    expect(result).toEqual({ status: "refused", message: DROP_LIVE_OFF_MESSAGE });
    expect(DROP_LIVE_OFF_MESSAGE).toContain("Live AI is off");
  });

  it("stops at the daily AI limit before the model is asked, and keeps nothing", async () => {
    vi.stubEnv("AI_UPLOADS_PER_DAY", "1");
    const { rt, transport, pat } = setup();
    const ok = await input();
    expect((await dropPdf(rt, pat, ok)).status).toBe("read");
    const calls = transport.requests.length;
    expect(await dropPdf(rt, pat, ok)).toEqual({ status: "refused", message: DAILY_LIMIT_MESSAGE });
    expect(transport.requests).toHaveLength(calls);
  });

  it("tells a person to split a PDF with too many scanned pages, and keeps it with a person", async () => {
    const { rt, pat } = setup();
    const bytes = await makePdf(Array.from({ length: MAX_SCAN_PAGES + 1 }, () => null));
    const result = await dropPdf(rt, pat, {
      fileName: "scan.pdf",
      bytes,
      fileId: "file-123-maple",
    });
    expect(result.status).toBe("needs-person");
    expect(result.message).toContain("more than 10 scanned pages");
  });

  it("gives one fixed sentence when something unexpected happens", async () => {
    const { rt, pat } = setup();
    rt.transport.complete = async () => {
      throw new Error("boom with /secret/path");
    };
    const result = await dropPdf(rt, pat, await input());
    expect(result.status).toBe("needs-person");
    const broken = { ...rt, ctx: undefined } as unknown as typeof rt;
    expect(await dropPdf(broken, pat, await input())).toEqual({
      status: "refused",
      message: UNEXPECTED_MESSAGE,
    });
  });
});

describe("confirming a contact the documents named", () => {
  it("saves it as the person's own entry and says so, or explains what is missing", async () => {
    const { rt, pat } = setup();
    const run = await dropStack(
      rt,
      await FIVE(["payoff.pdf", "hoa.pdf", "tax.pdf", "menu.pdf", "purchase-contract.pdf"]),
    );
    const fileId = run.fileId ?? "";
    expect(confirmContactNow(rt, pat, { fileId, key: "payoffLender", email: "" })).toMatchObject({
      ok: false,
      message: "Enter the contact's email address.",
    });
    expect(
      confirmContactNow(rt, pat, { fileId, key: "payoffLender", email: "payoffs@example.test" }),
    ).toEqual({
      ok: true,
      message: "Saved. The contact is on the file.",
    });
    expect(
      confirmContactNow(rt, pat, { fileId, key: "agent", email: "a@example.test" }),
    ).toMatchObject({
      ok: false,
      message: "That suggestion is no longer available.",
    });
  });
});

describe("openFileFromAddressNow", () => {
  it("says what is wrong with an address in plain words", () => {
    const { rt, pat } = setup();
    expect(openFileFromAddressNow(rt, pat, " ")).toEqual({
      ok: false,
      message: "Enter the property address.",
    });
  });
});
