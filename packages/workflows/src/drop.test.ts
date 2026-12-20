import {
  buildResaleRequest,
  type ModelRequest,
  type ModelResponse,
  type ModelTransport,
  ModelTransportError,
  RESALE_VARIANTS,
  RecordedTransport,
} from "@clearfile/ai";
import {
  buildResalePackage,
  CONTRACT_WILLOW,
  type DocumentFixture,
  getDocument,
  resalePackageAnswer,
} from "@clearfile/fixtures";
import { describe, expect, it } from "vitest";
import { confirmSuggestion, suggestContacts } from "./contact-suggestions";
import {
  DEMO_RESALE_OPTIONS,
  demoResalePackage,
  recordReads,
  recordResaleReads,
} from "./demo-recordings";
import { dropDocument, looksLikeResalePackage, UNKNOWN_KIND_MESSAGE } from "./drop";
import { startFile } from "./intake";
import { TYPE_UNCHECKED_MESSAGE } from "./process-document";
import { READ_FAILED_MESSAGE } from "./read-new-file";
import { RESALE_PACKAGE_ID, resaleOf } from "./resale";
import { createDemoRuntime } from "./runtime";

const PAYOFF_MAPLE = getDocument("doc-payoff-maple");
const HOA_OAK = getDocument("doc-hoa-oak");
const TAX_OAK = getDocument("doc-tax-oak");

type Known = { lines: readonly string[]; kind: string; fixture?: DocumentFixture };

const MENU = ["Synthetic Sample Cafe, made up for tests", "Soup of the day: tomato"];
const RESALE = demoResalePackage();
const USAGE = { inputTokens: 1, outputTokens: 1 };

/**
 * A recorded stand-in for the model that knows a stack of made-up documents by their first page.
 * What it answers for each is the careful reading the demo uses (each value copied from its line),
 * so the code under test does all the checking. It never touches the network.
 */
class StackTransport implements ModelTransport {
  readonly requests: ModelRequest[] = [];
  private readonly resale = new RecordedTransport();

  constructor(
    private readonly known: readonly Known[],
    private readonly fails: { kindCheck?: boolean; reads?: boolean } = {},
  ) {
    recordResaleReads(this.resale);
  }

  get kindChecks(): number {
    return this.requests.filter((r) => r.system.startsWith("You decide what kind")).length;
  }

  async complete(request: ModelRequest): Promise<ModelResponse> {
    this.requests.push(request);
    if (request.system.startsWith("You read a homeowners association resale package")) {
      return this.resale.complete(request);
    }
    const first = request.messages[0]?.content;
    const text = typeof first === "string" ? first : "";
    const hit = this.known.find((entry) => text.includes(entry.lines.join("\n")));
    if (request.system.startsWith("You decide what kind")) {
      if (this.fails.kindCheck) throw new Error("the scripted model is down");
      return {
        text: JSON.stringify({ kind: hit?.kind ?? "other", description: "menu" }),
        usage: USAGE,
      };
    }
    if (this.fails.reads) throw new Error("the scripted model is down");
    if (hit?.fixture === undefined) return { text: '{"fields":{}}', usage: USAGE };
    const recorded = new RecordedTransport();
    const id = /Document id: (\S+)/.exec(text)?.[1] ?? "";
    recordReads(recorded, { ...hit.fixture, id });
    return recorded.complete(request);
  }
}

const known = (fixture: DocumentFixture): Known => ({
  lines: fixture.pages[0]?.lines ?? [],
  kind: fixture.kind,
  fixture,
});
const pagesOf = (fixture: DocumentFixture): string[][] => fixture.pages.map((p) => [...p.lines]);
const STACK = [
  known(CONTRACT_WILLOW),
  known(PAYOFF_MAPLE),
  known(HOA_OAK),
  known(TAX_OAK),
  { lines: MENU, kind: "other" },
  { lines: RESALE.pages[0] ?? [], kind: "hoa-statement" },
];

function setup(fails: { kindCheck?: boolean; reads?: boolean } = {}) {
  const rt = createDemoRuntime({ env: {} });
  const transport = new StackTransport(STACK, fails);
  return { rt, transport, pat: rt.actAs("processor") };
}

async function dropped(
  rt: ReturnType<typeof createDemoRuntime>,
  transport: StackTransport,
  fileId: string | null,
  fixture: DocumentFixture,
) {
  const result = await dropDocument(rt.ctx, rt.actAs("processor"), transport, fileId, {
    fileName: `${fixture.id}.pdf`,
    pages: pagesOf(fixture),
  });
  if (!result.ok) throw new Error(result.reason);
  return result.value;
}

/** A drop that is known to land on a file. */
async function placed(
  rt: ReturnType<typeof createDemoRuntime>,
  transport: StackTransport,
  fileId: string | null,
  fixture: DocumentFixture,
) {
  const outcome = await dropped(rt, transport, fileId, fixture);
  if (outcome.outcome === "deferred") throw new Error("the document was deferred");
  return outcome;
}

describe("dropDocument with no file yet", () => {
  it("makes the file from a purchase contract, each value with its quote and page", async () => {
    const { rt, transport } = setup();
    const outcome = await dropped(rt, transport, null, CONTRACT_WILLOW);
    if (outcome.outcome !== "read") throw new Error("not read");
    expect(outcome).toMatchObject({ kind: "purchase-contract", created: true, resale: null });
    const file = rt.ctx.store.files.get(rt.ctx.tenantId, outcome.fileId);
    expect(file).toMatchObject({
      address: "27 Willow Court, Round Rock, TX 78664",
      state: "TX",
      stateSource: "address",
      stage: "intake",
      closingDate: "2027-01-29",
    });
    expect(file?.parties).toEqual([
      { role: "buyer", name: "Priya Natarajan and Tomas Whitfield" },
      { role: "seller", name: "Marguerite Oyelaran" },
    ]);
    expect(rt.ctx.ledger.facts[outcome.fileId]?.purchasePriceCents).toBe(38_950_000);
    expect(rt.ctx.ledger.readings[outcome.documentId]?.fields.purchase_price?.value).toMatchObject({
      quote: "Purchase price: $389,500.00",
      page: 1,
    });
    expect(rt.ctx.ledger.docMeta[outcome.documentId]?.upload).toMatchObject({
      fileName: `${CONTRACT_WILLOW.id}.pdf`,
      aiKind: "purchase-contract",
      dropped: true,
    });
    // One kind check, then three reads: the kind is asked once, not again inside the read.
    expect(transport.kindChecks).toBe(1);
    expect(transport.requests).toHaveLength(4);
    expect(rt.outbox.sent).toHaveLength(0);
  });

  it("keeps nothing for any other document: it waits for a file", async () => {
    const { rt, transport } = setup();
    const files = rt.ctx.store.files.list(rt.ctx.tenantId).length;
    const documents = rt.ctx.store.documents.list(rt.ctx.tenantId).length;
    for (const fixture of [PAYOFF_MAPLE, HOA_OAK]) {
      expect(await dropped(rt, transport, null, fixture)).toEqual({ outcome: "deferred" });
    }
    expect(rt.ctx.store.files.list(rt.ctx.tenantId)).toHaveLength(files);
    expect(rt.ctx.store.documents.list(rt.ctx.tenantId)).toHaveLength(documents);
    // Only the type check ran: no value of a deferred document was read.
    expect(transport.requests).toHaveLength(2);
  });

  it("does not make a file for a document it cannot place, or one a person must hold", async () => {
    const { rt, transport } = setup();
    const files = rt.ctx.store.files.list(rt.ctx.tenantId).length;
    const menu = await dropDocument(rt.ctx, rt.actAs("processor"), transport, null, {
      fileName: "menu.pdf",
      pages: [MENU],
    });
    const held = await dropDocument(rt.ctx, rt.actAs("processor"), transport, null, {
      fileName: "scan.pdf",
      pages: [[]],
      hold: "Too many scans.",
    });
    expect([menu, held]).toEqual([
      { ok: true, value: { outcome: "deferred" } },
      { ok: true, value: { outcome: "deferred" } },
    ]);
    expect(rt.ctx.store.files.list(rt.ctx.tenantId)).toHaveLength(files);
  });

  it("refuses when this person may not start a file", async () => {
    const { rt, transport } = setup();
    const result = await dropDocument(rt.ctx, rt.actAs("client"), transport, null, {
      fileName: "contract.pdf",
      pages: pagesOf(CONTRACT_WILLOW),
    });
    expect(result.ok).toBe(false);
  });
});

describe("dropDocument on a file", () => {
  async function startedFile() {
    const made = setup();
    const contract = await placed(made.rt, made.transport, null, CONTRACT_WILLOW);
    return { ...made, fileId: contract.fileId };
  }

  it("reads a document with the reader for its kind, and ticks its requirement once the file starts", async () => {
    const { rt, transport, pat, fileId } = await startedFile();
    const hoa = await dropped(rt, transport, fileId, HOA_OAK);
    expect(hoa).toMatchObject({ outcome: "read", kind: "hoa-statement", created: false });
    // At intake there is no checklist yet, so nothing ticks. Starting the file ticks what is clear.
    expect(
      rt.ctx.store.requirements.list(rt.ctx.tenantId).filter((r) => r.fileId === fileId),
    ).toEqual([]);
    expect(startFile(rt.ctx, pat, fileId).ok).toBe(true);
    const done = rt.ctx.store.requirements
      .list(rt.ctx.tenantId)
      .filter((r) => r.fileId === fileId && r.status === "satisfied")
      .map((r) => r.code);
    expect(done).toEqual(["purchase-contract", "hoa-letter"]);
  });

  it("ticks a requirement straight away on a file that has started", async () => {
    const { rt, transport, pat, fileId } = await startedFile();
    startFile(rt.ctx, pat, fileId);
    await dropped(rt, transport, fileId, HOA_OAK);
    const req = rt.ctx.store.requirements.get(rt.ctx.tenantId, `${fileId}:hoa-letter`);
    expect(req).toMatchObject({ status: "satisfied" });
    expect(rt.ctx.audit.list(rt.ctx.tenantId).map((e) => e.action)).toContain(
      "requirement.satisfied",
    );
  });

  it("keeps a document it cannot place as Needs a person, with no text and nothing guessed", async () => {
    const { rt, transport, fileId } = await startedFile();
    const before = transport.requests.length;
    const result = await dropDocument(rt.ctx, rt.actAs("processor"), transport, fileId, {
      fileName: "menu.pdf",
      pages: [MENU, MENU],
    });
    if (!result.ok || result.value.outcome !== "needs-person") throw new Error("not held");
    expect(result.value.reason).toBe(UNKNOWN_KIND_MESSAGE);
    const id = result.value.documentId;
    expect(rt.ctx.store.documents.get(rt.ctx.tenantId, id)).toMatchObject({
      kind: "other",
      pages: [[], []],
    });
    expect(rt.ctx.ledger.docMeta[id]).toMatchObject({
      needsPerson: UNKNOWN_KIND_MESSAGE,
      upload: { fileName: "menu.pdf", dropped: true },
    });
    expect(rt.ctx.ledger.readings[id]).toBeUndefined();
    // The type check only: no reader ran on it.
    expect(transport.requests).toHaveLength(before + 1);
  });

  it("says the kind could not be checked when the type check fails, and reads nothing", async () => {
    const { rt, pat, fileId } = await startedFile();
    const broken = new StackTransport(STACK, { kindCheck: true });
    const result = await dropDocument(rt.ctx, pat, broken, fileId, {
      fileName: "payoff.pdf",
      pages: pagesOf(PAYOFF_MAPLE),
    });
    expect(result).toMatchObject({
      ok: true,
      value: { outcome: "needs-person", reason: TYPE_UNCHECKED_MESSAGE },
    });
    expect(broken.requests).toHaveLength(1);
  });

  it("keeps a held PDF with a person and asks the model nothing", async () => {
    const { rt, transport, pat, fileId } = await startedFile();
    const before = transport.requests.length;
    const result = await dropDocument(rt.ctx, pat, transport, fileId, {
      fileName: "big-scan.pdf",
      pages: [[], []],
      hold: "Too many scanned pages.",
    });
    expect(result).toMatchObject({
      ok: true,
      value: { outcome: "needs-person", reason: "Too many scanned pages." },
    });
    expect(transport.requests).toHaveLength(before);
  });

  it("keeps the document with a person when the model gave no answer to any read", async () => {
    const { rt, pat, fileId } = await startedFile();
    const down = new StackTransport(STACK, { reads: true });
    const result = await dropDocument(rt.ctx, pat, down, fileId, {
      fileName: "payoff.pdf",
      pages: pagesOf(PAYOFF_MAPLE),
    });
    if (!result.ok || result.value.outcome !== "needs-person") throw new Error("not held");
    expect(result.value.reason).toBe(READ_FAILED_MESSAGE);
    expect(rt.ctx.ledger.docMeta[result.value.documentId]?.needsPerson).toBe(READ_FAILED_MESSAGE);
  });

  it("never accepts a value read from a scanned page", async () => {
    const { rt, transport, pat, fileId } = await startedFile();
    const result = await dropDocument(rt.ctx, pat, transport, fileId, {
      fileName: "hoa-scan.pdf",
      pages: pagesOf(HOA_OAK),
      scanPages: [1],
    });
    if (!result.ok || result.value.outcome !== "read") throw new Error("not read");
    const reading = rt.ctx.ledger.readings[result.value.documentId];
    expect(Object.values(reading?.fields ?? {}).map((f) => f.value.status)).not.toContain(
      "accepted",
    );
  });

  it("reads an HOA resale package a second time with the resale reader", async () => {
    const { rt, transport, pat, fileId } = await startedFile();
    const result = await dropDocument(rt.ctx, pat, transport, fileId, {
      fileName: "resale.pdf",
      pages: RESALE.pages,
    });
    if (!result.ok || result.value.outcome !== "read") throw new Error("not read");
    expect(result.value.resale).toMatch(/^Read twice\./);
    expect(resaleOf(rt.ctx, fileId)?.fileName).toBe("resale.pdf");
  });

  it("recognises a resale package by its printed title, never by a model's say-so", () => {
    expect(looksLikeResalePackage(RESALE.pages)).toBe(true);
    expect(looksLikeResalePackage(pagesOf(HOA_OAK))).toBe(false);
    expect(looksLikeResalePackage([["Resale certificate"], ["a"]])).toBe(false);
  });

  it("recognises a resale package whose text layer has its letters spaced apart", () => {
    const certificate = [
      "S u b d ivis io n In fo rm a t io n Co n c e rn in g 2517 Ex a m p le La n e",
      "T h e As so cia tio n ’s m a n a g in g a g e n t is Ex a m p le Pro p e rty M a n a g e m e n t",
    ];
    expect(looksLikeResalePackage([certificate, certificate, ["x"]])).toBe(true);
    // The form's own number in the footer is enough for a two-page certificate.
    expect(looksLikeResalePackage([["TREC NO. 3 7 - 5"], ["a"]])).toBe(true);
    expect(looksLikeResalePackage([["TREC NO. 37-5"]])).toBe(false);
    expect(looksLikeResalePackage([["Trec No. 38-1"], ["a"]])).toBe(false);
  });
});

describe("a document whose kind could not be checked says why", () => {
  const failing = (error: Error): ModelTransport => ({
    complete: async () => {
      throw error;
    },
  });
  const reasonFor = async (transport: ModelTransport): Promise<string> => {
    const rt = createDemoRuntime({ env: {} });
    const opened = await placed(rt, new StackTransport(STACK), null, CONTRACT_WILLOW);
    const result = await dropDocument(rt.ctx, rt.actAs("processor"), transport, opened.fileId, {
      fileName: "x.pdf",
      pages: [["Some page of a made-up document"]],
    });
    if (!result.ok || result.value.outcome !== "needs-person") throw new Error("not held");
    return result.value.reason;
  };

  it("names a document that is too long, an answer cut off, a service that was too slow, an answer that was not understood, and a failed service", async () => {
    const reasons = {
      tooLong: await reasonFor(failing(new ModelTransportError("big", 413, "too-long"))),
      cutOff: await reasonFor(failing(new ModelTransportError("cut", null, "cut-off"))),
      slow: await reasonFor(failing(new ModelTransportError("slow", null, "timeout"))),
      garbled: await reasonFor({ complete: async () => ({ text: "hmm", usage: USAGE }) }),
      down: await reasonFor(failing(new Error("down"))),
    };
    expect(reasons.tooLong).toContain("too long");
    expect(reasons.cutOff).toContain("ran out of room");
    expect(reasons.slow).toContain("took too long");
    expect(reasons.garbled).toContain("could not be understood");
    expect(reasons.down).toBe(TYPE_UNCHECKED_MESSAGE);
    expect(new Set(Object.values(reasons)).size).toBe(5);
  });
});

describe("a resale package whose text layer has its letters spaced apart", () => {
  const spacedPages = RESALE.pages.map((lines) => lines.map((line) => Array.from(line).join(" ")));

  /** Says "HOA statement" to the kind check, reads nothing, and answers the resale reads from the fixture. */
  function transportFor(pages: string[][]): ModelTransport {
    const resale = new RecordedTransport();
    const input = {
      id: RESALE_PACKAGE_ID,
      pages: pages.map((lines, i) => ({ page: i + 1, lines })),
    };
    const fixture = buildResalePackage(DEMO_RESALE_OPTIONS);
    const answer = JSON.stringify(resalePackageAnswer(fixture, DEMO_RESALE_OPTIONS));
    for (const variant of RESALE_VARIANTS)
      resale.record(buildResaleRequest(input, variant), answer);
    return {
      async complete(request) {
        if (request.system.startsWith("You read a homeowners association resale package")) {
          return resale.complete(request);
        }
        const text = request.system.startsWith("You decide what kind")
          ? JSON.stringify({ kind: "hoa-statement", description: "hoa certificate" })
          : '{"fields":{}}';
        return { text, usage: USAGE };
      },
    };
  }

  it("is read by the resale reader, and its values are accepted on the cited pages", async () => {
    const rt = createDemoRuntime({ env: {} });
    const pat = rt.actAs("processor");
    const opened = await placed(rt, new StackTransport(STACK), null, CONTRACT_WILLOW);
    const result = await dropDocument(rt.ctx, pat, transportFor(spacedPages), opened.fileId, {
      fileName: "certificate.pdf",
      pages: spacedPages,
    });
    if (!result.ok || result.value.outcome !== "read") throw new Error("not read");
    expect(result.value.resale).toMatch(/^Read twice\. [1-9]\d* of \d+ certificate items accepted/);
    expect(resaleOf(rt.ctx, opened.fileId)?.fileName).toBe("certificate.pdf");
  });

  it("is not read by the resale reader when it does not print the form's words", async () => {
    const rt = createDemoRuntime({ env: {} });
    const pat = rt.actAs("processor");
    const opened = await placed(rt, new StackTransport(STACK), null, CONTRACT_WILLOW);
    const other = [["R e g u l a r  s t a t e m e n t"], ["B a l a n c e"], ["P a g e  t h r e e"]];
    const result = await dropDocument(rt.ctx, pat, transportFor(other), opened.fileId, {
      fileName: "statement.pdf",
      pages: other,
    });
    if (!result.ok || result.value.outcome !== "read") throw new Error("not read");
    expect(result.value.resale).toBeNull();
  });
});

describe("a whole stack, in the order a person drops it", () => {
  it("lands every document on one file and says what each one is", async () => {
    const { rt, transport, pat } = setup();
    const stack = [PAYOFF_MAPLE, HOA_OAK, TAX_OAK, CONTRACT_WILLOW];
    let fileId: string | null = null;
    const waiting: DocumentFixture[] = [];
    for (const fixture of stack) {
      const outcome = await dropped(rt, transport, fileId, fixture);
      if (outcome.outcome === "deferred") waiting.push(fixture);
      else fileId = outcome.fileId;
    }
    expect(fileId).not.toBeNull();
    for (const fixture of waiting) await dropped(rt, transport, fileId, fixture);
    const docs = rt.ctx.store.documents.list(rt.ctx.tenantId).filter((d) => d.fileId === fileId);
    expect(docs.map((d) => rt.ctx.ledger.docMeta[d.id]?.upload?.aiKind).sort()).toEqual([
      "hoa-statement",
      "payoff-letter",
      "purchase-contract",
      "tax-bill",
    ]);
    expect(startFile(rt.ctx, pat, fileId ?? "").ok).toBe(true);
  });
});

describe("contact suggestions", () => {
  async function withPayoffAndResale() {
    const { rt, transport, pat } = setup();
    const contract = await placed(rt, transport, null, CONTRACT_WILLOW);
    await dropped(rt, transport, contract.fileId, PAYOFF_MAPLE);
    await dropDocument(rt.ctx, pat, transport, contract.fileId, {
      fileName: "resale.pdf",
      pages: RESALE.pages,
    });
    return { rt, pat, fileId: contract.fileId };
  }

  it("names the payoff desk and the HOA manager, each with the quote and page it came from", async () => {
    const { rt, fileId } = await withPayoffAndResale();
    const found = suggestContacts(rt.ctx, fileId);
    expect(found.map((s) => s.key)).toEqual(["payoffLender", "hoa"]);
    expect(found[0]).toMatchObject({
      name: "Harbor Mortgage Servicing",
      email: null,
      source: { document: "doc-payoff-maple.pdf", page: 2 },
    });
    expect(found[0]?.source.quote).toContain("Harbor Mortgage Servicing");
    expect(found[1]).toMatchObject({
      name: "Example Management LLC",
      source: { document: "resale.pdf" },
    });
    // Nothing is saved until a person confirms.
    expect(rt.ctx.ledger.contacts[fileId]).toEqual({});
  });

  it("saves a suggestion as the person's own entry, and asks for the email the document did not print", async () => {
    const { rt, pat, fileId } = await withPayoffAndResale();
    const missing = confirmSuggestion(rt.ctx, pat, fileId, "payoffLender", "");
    expect(missing).toMatchObject({ ok: false, problems: { email: expect.any(String) } });
    expect(rt.ctx.ledger.contacts[fileId]).toEqual({});
    const saved = confirmSuggestion(rt.ctx, pat, fileId, "payoffLender", "payoffs@example.test");
    expect(saved.ok).toBe(true);
    expect(rt.ctx.ledger.contacts[fileId]?.payoffLender).toMatchObject({
      name: "Harbor Mortgage Servicing",
      email: "payoffs@example.test",
      enteredBy: pat.id,
    });
    expect(rt.ctx.audit.list(rt.ctx.tenantId).map((e) => e.action)).toContain(
      "contact.suggestion-confirmed",
    );
    // A saved contact is no longer suggested, and a key nobody suggested is refused.
    expect(suggestContacts(rt.ctx, fileId).map((s) => s.key)).toEqual(["hoa"]);
    expect(confirmSuggestion(rt.ctx, pat, fileId, "payoffLender", "x@example.test")).toMatchObject({
      ok: false,
    });
    expect(confirmSuggestion(rt.ctx, pat, fileId, "agent", "a@example.test")).toMatchObject({
      ok: false,
    });
  });

  it("takes the HOA manager from the HOA statement when there is no resale package", async () => {
    const { rt, transport } = setup();
    const contract = await placed(rt, transport, null, CONTRACT_WILLOW);
    await dropped(rt, transport, contract.fileId, HOA_OAK);
    expect(suggestContacts(rt.ctx, contract.fileId)).toMatchObject([
      { key: "hoa", name: "Oak Ridge", email: null },
    ]);
  });

  it("suggests nothing for a value nobody proved", async () => {
    const { rt, transport, pat } = setup();
    const contract = await placed(rt, transport, null, CONTRACT_WILLOW);
    await dropDocument(rt.ctx, pat, transport, contract.fileId, {
      fileName: "payoff-scan.pdf",
      pages: pagesOf(PAYOFF_MAPLE),
      scanPages: [1, 2],
    });
    expect(suggestContacts(rt.ctx, contract.fileId)).toEqual([]);
  });
});
