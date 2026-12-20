import {
  buildKindRequest,
  type DocumentInput,
  type ModelRequest,
  type ModelResponse,
  type ModelTransport,
  RecordedResponseMissingError,
  RecordedTransport,
} from "@clearfile/ai";
import { testDeps, UNKNOWN_CLOSING_DATE } from "@clearfile/core";
import {
  CONTRACT_ALDER_SMUDGED,
  CONTRACT_HAWTHORN,
  CONTRACT_WILLOW,
  type DocumentFixture,
  getDocument,
} from "@clearfile/fixtures";
import { describe, expect, it } from "vitest";
import { recordReads } from "./demo-recordings";
import { changeFileState } from "./file-state";
import { startFile } from "./intake";
import { NEW_FILE_TITLE } from "./new-file";
import { createFileFromContract } from "./read-new-file";
import { resolveField } from "./review";
import { createDemoRuntime } from "./runtime";
import { exportWorkspace, importWorkspace } from "./snapshot";

/**
 * Hand-written model answers for the synthetic contracts in packages/fixtures. The document id is
 * made up by the app for each upload, so each recording is made for the id the request carries,
 * from the pages the request carries. The answers are the same oracle the demo uses: each value is
 * copied from its printed line, and a smudged or missing one is null.
 */
class RecordedByContent implements ModelTransport {
  readonly requests: ModelRequest[] = [];
  constructor(
    private readonly known: readonly DocumentFixture[],
    private readonly kind: string = "purchase-contract",
  ) {}

  async complete(request: ModelRequest): Promise<ModelResponse> {
    this.requests.push(request);
    const text =
      typeof request.messages[0]?.content === "string" ? request.messages[0].content : "";
    const id = /(?:Document id: |=== Page )(\S+)/.exec(text)?.[1] ?? "";
    for (const fixture of this.known) {
      const recorded = new RecordedTransport();
      const doc = { ...fixture, id: id || fixture.id };
      recordReads(recorded, doc);
      const input: DocumentInput = { id: doc.id, kind: doc.kind, pages: doc.pages };
      recorded.record(
        buildKindRequest(input),
        JSON.stringify({ kind: this.kind, description: "contract" }),
      );
      try {
        return await recorded.complete(request);
      } catch (error) {
        if (!(error instanceof RecordedResponseMissingError)) throw error;
      }
    }
    throw new RecordedResponseMissingError("none", "no synthetic contract matches this request");
  }
}

const pagesOf = (doc: DocumentFixture): string[][] => doc.pages.map((page) => [...page.lines]);

function runtime() {
  return createDemoRuntime({ env: {} });
}

const PAYOFF = getDocument("doc-payoff-maple");

describe("createFileFromContract", () => {
  it("makes a file from what the contract says, each value with its quote and page", async () => {
    const rt = runtime();
    const pat = rt.actAs("processor");
    const made = await createFileFromContract(
      rt.ctx,
      pat,
      new RecordedByContent([CONTRACT_WILLOW]),
      {
        fileName: "willow-contract.pdf",
        pages: pagesOf(CONTRACT_WILLOW),
      },
    );
    if (!made.ok) throw new Error(made.reason);
    expect(made.value.outcome).toBe("read");
    const file = rt.ctx.store.files.get(rt.ctx.tenantId, made.value.fileId);
    expect(file).toMatchObject({
      address: "27 Willow Court, Round Rock, TX 78664",
      stage: "intake",
      closingDate: "2027-01-29",
    });
    expect(file?.parties).toEqual([
      { role: "buyer", name: "Priya Natarajan and Tomas Whitfield" },
      { role: "seller", name: "Marguerite Oyelaran" },
    ]);
    expect(rt.ctx.ledger.facts[made.value.fileId]?.purchasePriceCents).toBe(38_950_000);
    const reading = rt.ctx.ledger.readings[made.value.documentId];
    expect(reading?.fields.property_address?.value).toEqual({
      value: "27 Willow Court, Round Rock, TX 78664",
      quote: "Property address: 27 Willow Court, Round Rock, TX 78664",
      page: 1,
      status: "accepted",
    });
    expect(reading?.fields.earnest_money?.value).toMatchObject({
      value: "5000.00",
      quote: "Earnest money deposit: $5,000.00",
    });
    expect(reading?.fields.contract_date?.value).toMatchObject({ value: "2026-12-08" });
    expect(reading?.fields.closing_date?.value).toMatchObject({ page: 2, value: "2027-01-29" });
    expect(JSON.stringify(rt.ctx.ledger.readings[made.value.documentId])).not.toMatch(/Birch/);
    const doc = rt.ctx.store.documents.get(rt.ctx.tenantId, made.value.documentId);
    expect(doc?.kind).toBe("purchase-contract");
    expect(rt.ctx.ledger.docMeta[made.value.documentId]?.upload?.fileName).toBe(
      "willow-contract.pdf",
    );
    // Everything settled, so the file can start; nothing was sent to anyone.
    expect(startFile(rt.ctx, pat, made.value.fileId).ok).toBe(true);
    expect(rt.outbox.sent).toHaveLength(0);
  });

  it("raises no 'closing date differs' check for a new file that had no closing date yet", async () => {
    const rt = runtime();
    const made = await createFileFromContract(
      rt.ctx,
      rt.actAs("processor"),
      new RecordedByContent([CONTRACT_WILLOW]),
      { fileName: "willow-contract.pdf", pages: pagesOf(CONTRACT_WILLOW) },
    );
    if (!made.ok) throw new Error(made.reason);
    // The file has the contract's date now. Nothing differs, and the stand-in date is never shown.
    expect(rt.ctx.store.files.get(rt.ctx.tenantId, made.value.fileId)?.closingDate).toBe(
      "2027-01-29",
    );
    const raised = Object.values(rt.ctx.ledger.flags).filter((f) => f.fileId === made.value.fileId);
    expect(raised.map((f) => f.code)).not.toContain("closing-date-differs");
    expect(JSON.stringify(rt.ctx.ledger)).not.toContain("2099");
  });

  it("makes two different files from two different contracts, each with its own values", async () => {
    const rt = runtime();
    const pat = rt.actAs("processor");
    const transport = new RecordedByContent([CONTRACT_WILLOW, CONTRACT_HAWTHORN]);
    const first = await createFileFromContract(rt.ctx, pat, transport, {
      fileName: "a.pdf",
      pages: pagesOf(CONTRACT_WILLOW),
    });
    const second = await createFileFromContract(rt.ctx, pat, transport, {
      fileName: "b.pdf",
      pages: pagesOf(CONTRACT_HAWTHORN),
    });
    if (!first.ok || !second.ok) throw new Error("both should be made");
    expect(first.value.fileId).not.toBe(second.value.fileId);
    const [a, b] = [first.value, second.value].map((v) => ({
      file: rt.ctx.store.files.get(rt.ctx.tenantId, v.fileId),
      reading: rt.ctx.ledger.readings[v.documentId],
      price: rt.ctx.ledger.facts[v.fileId]?.purchasePriceCents,
    }));
    expect(a?.file?.address).toBe("27 Willow Court, Round Rock, TX 78664");
    expect(b?.file?.address).toBe("914 Hawthorn Lane, Georgetown, TX 78626");
    expect(b?.file?.parties).toEqual([
      { role: "buyer", name: "Daniela Kowalczyk" },
      { role: "seller", name: "Everett and Ruth Lindahl" },
    ]);
    expect(b?.file?.closingDate).toBe("2027-02-19");
    expect([a?.price, b?.price]).toEqual([38_950_000, 51_200_000]);
    expect(a?.reading?.fields.purchase_price?.value.quote).toBe("Purchase price: $389,500.00");
    expect(b?.reading?.fields.purchase_price?.value.quote).toBe("Purchase price: $512,000.00");
    expect(a?.reading?.fields.seller_name?.value.value).toBe("Marguerite Oyelaran");
    expect(b?.reading?.fields.seller_name?.value.value).toBe("Everett and Ruth Lindahl");
  });

  it("leaves a value it cannot prove unknown, never zero, and the file waits for a person", async () => {
    const rt = runtime();
    const pat = rt.actAs("processor");
    const made = await createFileFromContract(
      rt.ctx,
      pat,
      new RecordedByContent([CONTRACT_ALDER_SMUDGED]),
      { fileName: "Pasted text", pages: pagesOf(CONTRACT_ALDER_SMUDGED) },
    );
    if (!made.ok) throw new Error(made.reason);
    const fields = rt.ctx.ledger.readings[made.value.documentId]?.fields ?? {};
    for (const key of ["purchase_price", "closing_date"]) {
      expect(fields[key]?.value.status, key).not.toBe("accepted");
      expect(fields[key]?.value.value, key).toBeNull();
    }
    expect(fields.property_address?.value.status).toBe("accepted");
    const file = rt.ctx.store.files.get(rt.ctx.tenantId, made.value.fileId);
    expect(file?.address).toBe("5 Alder Row, Cedar Park, TX 78613");
    expect(file?.closingDate).toBe(UNKNOWN_CLOSING_DATE);
    expect(rt.ctx.ledger.facts[made.value.fileId]?.purchasePriceCents).toBeNull();
    expect(startFile(rt.ctx, pat, made.value.fileId)).toEqual({
      ok: false,
      reason: "Settle these contract fields first: Purchase price, Closing date",
    });
  });

  it("survives being saved and loaded as a live workspace, with its quotes, pages and unknowns", async () => {
    const rt = runtime();
    const pat = rt.actAs("processor");
    const made = await createFileFromContract(
      rt.ctx,
      pat,
      new RecordedByContent([CONTRACT_ALDER_SMUDGED]),
      { fileName: "Pasted text", pages: pagesOf(CONTRACT_ALDER_SMUDGED) },
    );
    if (!made.ok) throw new Error(made.reason);
    // The saved form is plain JSON: a NUL character would be refused by the database.
    const saved = JSON.stringify(exportWorkspace(rt.ctx));
    expect(saved).not.toContain("\\u0000");
    const loaded = importWorkspace(JSON.parse(saved));
    const { fileId, documentId } = made.value;
    const file = loaded.store.files.get(loaded.tenantId, fileId);
    expect(file?.address).toBe("5 Alder Row, Cedar Park, TX 78613");
    expect(file?.closingDate).toBe(UNKNOWN_CLOSING_DATE);
    expect(loaded.ledger.readings[documentId]).toEqual(rt.ctx.ledger.readings[documentId]);
    expect(loaded.ledger.facts[fileId]?.purchasePriceCents).toBeNull();
    expect(loaded.audit.verify(loaded.tenantId)).toEqual({ ok: true });
    expect(loaded.store.audit.list(loaded.tenantId).map((e) => e.action)).toContain(
      "file.details-from-contract",
    );
  });

  it("will not start a read file until the closing date is settled, and then builds real due dates", async () => {
    const rt = runtime();
    const pat = rt.actAs("processor");
    const made = await createFileFromContract(
      rt.ctx,
      pat,
      new RecordedByContent([CONTRACT_ALDER_SMUDGED]),
      { fileName: "Pasted text", pages: pagesOf(CONTRACT_ALDER_SMUDGED) },
    );
    if (!made.ok) throw new Error(made.reason);
    const { fileId, documentId } = made.value;
    const mine = () =>
      rt.ctx.store.requirements.list(rt.ctx.tenantId).filter((r) => r.fileId === fileId);
    const price = resolveField(
      rt.ctx,
      pat,
      documentId,
      "purchase_price",
      "$425,000",
      "Price is on page 1",
    );
    expect(price.ok).toBe(true);
    // The price is settled, the closing date is not: the file still cannot start.
    expect(startFile(rt.ctx, pat, fileId).ok).toBe(false);
    expect(mine()).toEqual([]);
    expect(rt.ctx.store.files.get(rt.ctx.tenantId, fileId)?.closingDate).toBe(UNKNOWN_CLOSING_DATE);
    const date = resolveField(
      rt.ctx,
      pat,
      documentId,
      "closing_date",
      "2027-03-12",
      "Date is on page 1",
    );
    expect(date.ok).toBe(true);
    expect(rt.ctx.store.files.get(rt.ctx.tenantId, fileId)?.closingDate).toBe("2027-03-12");
    const started = startFile(rt.ctx, pat, fileId);
    expect(started.ok).toBe(true);
    expect(mine().length).toBeGreaterThan(0);
    expect(mine().some((r) => r.dueAt.startsWith("2099"))).toBe(false);
  });

  it("titles a file 'New file (address to confirm)' until a person gives the address", async () => {
    const rt = runtime();
    const pat = rt.actAs("processor");
    const noAddress = {
      ...CONTRACT_HAWTHORN,
      id: "live-contract-no-address",
      pages: CONTRACT_HAWTHORN.pages.map((page) => ({
        ...page,
        lines: page.lines.filter((line) => !line.startsWith("Property address:")),
      })),
    };
    const made = await createFileFromContract(rt.ctx, pat, new RecordedByContent([noAddress]), {
      fileName: "c.pdf",
      pages: pagesOf(noAddress),
    });
    if (!made.ok) throw new Error(made.reason);
    const id = made.value.fileId;
    expect(rt.ctx.store.files.get(rt.ctx.tenantId, id)?.address).toBe(NEW_FILE_TITLE);
    expect(startFile(rt.ctx, pat, id)).toEqual({
      ok: false,
      reason: "Settle these contract fields first: Property address",
    });
    const saved = resolveField(
      rt.ctx,
      pat,
      made.value.documentId,
      "property_address",
      "5 Alder Row, Cedar Park, TX 78613",
      "Address is on the cover sheet",
    );
    expect(saved.ok).toBe(true);
    expect(rt.ctx.store.files.get(rt.ctx.tenantId, id)?.address).toBe(
      "5 Alder Row, Cedar Park, TX 78613",
    );
    // Earnest money and the contract date are not printed, and do not hold the file back.
    expect(startFile(rt.ctx, pat, id).ok).toBe(true);
  });

  it("keeps the file and the document, with nothing invented, when the model gives no answer", async () => {
    const rt = runtime();
    const failing: ModelTransport = {
      complete: async () => {
        throw new Error("The model service is down");
      },
    };
    const made = await createFileFromContract(rt.ctx, rt.actAs("processor"), failing, {
      fileName: "contract.pdf",
      pages: pagesOf(CONTRACT_WILLOW),
    });
    if (!made.ok) throw new Error(made.reason);
    expect(made.value.outcome).toBe("held");
    expect(made.value.message).toMatch(/could not check/);
    const id = made.value.fileId;
    expect(rt.ctx.store.files.get(rt.ctx.tenantId, id)).toMatchObject({
      address: NEW_FILE_TITLE,
      stage: "intake",
      closingDate: UNKNOWN_CLOSING_DATE,
      parties: [],
    });
    expect(rt.ctx.ledger.docMeta[made.value.documentId]?.needsPerson).toBe(made.value.message);
    const fields = Object.values(rt.ctx.ledger.readings[made.value.documentId]?.fields ?? {});
    expect(fields.length).toBeGreaterThan(5);
    expect(fields.every((f) => f.value.status === "unknown" && f.value.value === null)).toBe(true);
  });

  it("keeps the text and says so when the three reads all fail after the kind was confirmed", async () => {
    const rt = runtime();
    const kindOnly = new RecordedTransport();
    const doc = { ...CONTRACT_WILLOW };
    const answers: ModelTransport = {
      complete: async (request) => {
        if (request.output === "json" && request.maxTokens === 200) {
          return {
            text: JSON.stringify({ kind: "purchase-contract", description: "contract" }),
            usage: { inputTokens: 0, outputTokens: 0 },
          };
        }
        return kindOnly.complete(request);
      },
    };
    const made = await createFileFromContract(rt.ctx, rt.actAs("processor"), answers, {
      fileName: "contract.pdf",
      pages: pagesOf(doc),
    });
    if (!made.ok) throw new Error(made.reason);
    expect(made.value.outcome).toBe("unread");
    expect(made.value.message).toMatch(/did not answer/);
    const stored = rt.ctx.store.documents.get(rt.ctx.tenantId, made.value.documentId);
    expect(stored?.pages[0]?.length).toBeGreaterThan(0);
    expect(rt.ctx.ledger.docMeta[made.value.documentId]?.needsPerson).toBe(made.value.message);
    expect(rt.ctx.store.files.get(rt.ctx.tenantId, made.value.fileId)?.address).toBe(
      NEW_FILE_TITLE,
    );
  });

  it("does not read a document that is not a contract, and keeps it with a person", async () => {
    const rt = runtime();
    const made = await createFileFromContract(
      rt.ctx,
      rt.actAs("processor"),
      new RecordedByContent([PAYOFF], "payoff-letter"),
      { fileName: "letter.pdf", pages: pagesOf(PAYOFF) },
    );
    if (!made.ok) throw new Error(made.reason);
    expect(made.value.outcome).toBe("held");
    expect(made.value.message).toMatch(/does not look like a purchase contract/);
    expect(rt.ctx.ledger.docMeta[made.value.documentId]?.needsPerson).toBeDefined();
    expect(rt.ctx.store.files.get(rt.ctx.tenantId, made.value.fileId)?.address).toBe(
      NEW_FILE_TITLE,
    );
  });

  it("keeps a held PDF (too many scans) with every value unknown, and reads nothing", async () => {
    const rt = runtime();
    const transport = new RecordedByContent([]);
    const made = await createFileFromContract(rt.ctx, rt.actAs("processor"), transport, {
      fileName: "scan.pdf",
      pages: [[], []],
      hold: "This PDF has too many scanned pages. A person must read it.",
    });
    if (!made.ok) throw new Error(made.reason);
    expect(made.value).toMatchObject({
      outcome: "held",
      message: "This PDF has too many scanned pages. A person must read it.",
    });
    expect(transport.requests).toHaveLength(0);
  });

  it("never accepts a value quoted from a scanned page", async () => {
    const rt = runtime();
    const made = await createFileFromContract(
      rt.ctx,
      rt.actAs("processor"),
      new RecordedByContent([CONTRACT_WILLOW]),
      {
        fileName: "scan.pdf",
        pages: pagesOf(CONTRACT_WILLOW),
        scanPages: [1, 2],
      },
    );
    if (!made.ok) throw new Error(made.reason);
    const fields = Object.values(rt.ctx.ledger.readings[made.value.documentId]?.fields ?? {});
    expect(fields.every((f) => f.value.status !== "accepted")).toBe(true);
    expect(made.value.message).toMatch(/scanned pages always wait for you/);
    expect(rt.ctx.store.files.get(rt.ctx.tenantId, made.value.fileId)?.address).toBe(
      NEW_FILE_TITLE,
    );
  });

  it("refuses a client link and creates nothing", async () => {
    const rt = runtime();
    const before = rt.ctx.store.files.list(rt.ctx.tenantId).length;
    const made = await createFileFromContract(rt.ctx, rt.users.client, new RecordedByContent([]), {
      fileName: "x.pdf",
      pages: [["x"]],
    });
    expect(made.ok).toBe(false);
    expect(rt.ctx.store.files.list(rt.ctx.tenantId)).toHaveLength(before);
  });

  it("is deterministic with injected ids", async () => {
    const rt = createDemoRuntime({ env: {}, deps: testDeps() });
    expect(rt.ctx.deps.newId()).toMatch(/^id-/);
  });
});

/** The Hawthorn contract with another property address printed on it (made up, for the tests). */
const withAddress = (id: string, address: string): DocumentFixture => ({
  ...CONTRACT_HAWTHORN,
  id,
  pages: CONTRACT_HAWTHORN.pages.map((page) => ({
    ...page,
    lines: page.lines.map((line) =>
      line.startsWith("Property address:") ? `Property address: ${address}` : line,
    ),
  })),
});

describe("the state of a file made from a contract", () => {
  async function read(address: string) {
    const rt = runtime();
    const pat = rt.actAs("processor");
    const doc = withAddress("live-contract-state", address);
    const made = await createFileFromContract(rt.ctx, pat, new RecordedByContent([doc]), {
      fileName: "c.pdf",
      pages: pagesOf(doc),
    });
    if (!made.ok) throw new Error(made.reason);
    const file = () => rt.ctx.store.files.get(rt.ctx.tenantId, made.value.fileId);
    return { rt, pat, id: made.value.fileId, file, documentId: made.value.documentId };
  }

  it("follows the read address: a Washington contract is an escrow file", async () => {
    const { rt, pat, id, file } = await read("100 Example Way, Olympia, WA 98501");
    expect(file()).toMatchObject({
      state: "WA",
      statePracticeModel: "escrow",
      stateSource: "address",
    });
    const note = rt.ctx.audit
      .list(rt.ctx.tenantId)
      .find((e) => e.action === "file.details-from-contract");
    expect(note?.after).toContain("state WA");
    const started = startFile(rt.ctx, pat, id);
    if (!started.ok) throw new Error(started.reason);
    expect(started.value.map((r) => r.code)).toContain("escrow-instructions");
  });

  it("never turns an address with no state into a state: the file says so and waits", async () => {
    const { rt, pat, id, file } = await read("100 Example Way, Olympia");
    expect(file()).toMatchObject({ state: "TX", stateSource: "assumed" });
    expect(startFile(rt.ctx, pat, id)).toEqual({
      ok: false,
      reason: "Confirm the state first. State not found in the address: set to TX. Change it.",
    });
    expect(changeFileState(rt.ctx, pat, id, "WA").ok).toBe(true);
    expect(startFile(rt.ctx, pat, id).ok).toBe(true);
    expect(file()).toMatchObject({ state: "WA", statePracticeModel: "escrow" });
  });

  it("follows a corrected address, but never overrides a state a person chose", async () => {
    const fixed = await read("100 Example Way, Olympia");
    resolveField(
      fixed.rt.ctx,
      fixed.pat,
      fixed.documentId,
      "property_address",
      "100 Example Way, Olympia, WA 98501",
      "fixed",
    );
    expect(fixed.file()).toMatchObject({ state: "WA", stateSource: "address" });
    resolveField(
      fixed.rt.ctx,
      fixed.pat,
      fixed.documentId,
      "property_address",
      "100 Example Way, Olympia",
      "no state after all",
    );
    expect(fixed.file()).toMatchObject({ state: "TX", stateSource: "assumed" });

    const chosen = await read("100 Example Way, Olympia, WA 98501");
    changeFileState(chosen.rt.ctx, chosen.pat, chosen.id, "OR");
    resolveField(
      chosen.rt.ctx,
      chosen.pat,
      chosen.documentId,
      "property_address",
      "200 Sample Road, Round Rock, TX 78664",
      "moved",
    );
    expect(chosen.file()).toMatchObject({ state: "OR", stateSource: "entered" });
  });

  it("keeps the home state, marked assumed, when nothing could be read", async () => {
    const rt = runtime();
    const failing: ModelTransport = {
      complete: async () => {
        throw new Error("The model service is down");
      },
    };
    const made = await createFileFromContract(rt.ctx, rt.actAs("processor"), failing, {
      fileName: "contract.pdf",
      pages: pagesOf(CONTRACT_WILLOW),
    });
    if (!made.ok) throw new Error(made.reason);
    expect(rt.ctx.store.files.get(rt.ctx.tenantId, made.value.fileId)).toMatchObject({
      state: "TX",
      stateSource: "assumed",
    });
  });
});
