import { describe, expect, it } from "vitest";
import { dropPdf, openFileFromAddressNow } from "./drop-commands";
import { buildDropSummary, readCounts } from "./drop-model";
import { CONTRACT_LINES, HOA_LINES, PAYOFF_LINES, STACK } from "./drop-stack";
import { liveRuntime, makePdf, StackTransport } from "./test-pdf";

const FILE = "file-123-maple";

function setup(docs = STACK) {
  const rt = liveRuntime(new StackTransport(docs));
  return { rt, pat: rt.actAs("processor") };
}

async function drop(
  rt: ReturnType<typeof liveRuntime>,
  lines: string[],
  fileId: string,
  name = "doc.pdf",
) {
  const result = await dropPdf(rt, rt.actAs("processor"), {
    fileId,
    fileName: name,
    bytes: await makePdf([lines]),
  });
  expect(result.status, result.message).toBe("read");
}

describe("buildDropSummary", () => {
  it("is empty for a file nothing was dropped on, and for a file that is not there", () => {
    const { rt } = setup();
    const empty = { rows: [], checklist: [], notes: [], suggestions: [] };
    expect(buildDropSummary(rt.ctx, FILE)).toEqual(empty);
    expect(buildDropSummary(rt.ctx, "file-nope")).toEqual(empty);
  });

  it("lists a value nobody could prove as 'Check this', and says why the requirement is still open", async () => {
    const partial = STACK.map((d) =>
      d.kind === "hoa-statement"
        ? { ...d, fields: { ...d.fields, balance_due: { value: null, quote: null, page: null } } }
        : d,
    );
    const { rt, pat } = setup(partial);
    const fileId =
      openFileFromAddressNow(rt, pat, "14 Example Lane, Round Rock, TX 78664").fileId ?? "";
    await drop(rt, CONTRACT_LINES, fileId, "contract.pdf");
    await drop(rt, HOA_LINES, fileId, "hoa.pdf");
    const summary = buildDropSummary(rt.ctx, fileId);
    expect(summary.rows).toEqual([
      expect.objectContaining({ name: "contract.pdf" }),
      expect.objectContaining({
        name: "hoa.pdf",
        kind: "HOA statement",
        pages: 1,
        tone: "review",
        headline: "3 of 4 values read",
        toCheck: ["Total balance due"],
      }),
    ]);
    const line = summary.checklist.find((l) => l.label === "HOA payoff and status letter");
    expect(line).toMatchObject({
      state: "open",
      reason: "Read, but 1 thing needs a person before it counts.",
    });
  });

  it("shows no checklist of its own once a file has started: the file has the real one", async () => {
    const { rt } = setup();
    await drop(rt, HOA_LINES, FILE, "hoa.pdf");
    const summary = buildDropSummary(rt.ctx, FILE);
    expect(summary.rows).toHaveLength(1);
    expect(summary.checklist).toEqual([]);
    // The engine ticked the requirement the document is for.
    expect(rt.ctx.store.requirements.get(rt.ctx.tenantId, `${FILE}:hoa-letter`)?.status).toBe(
      "satisfied",
    );
  });

  it("gives the plain reason a requirement a document cannot settle stays open", async () => {
    const { rt, pat } = setup();
    const opened = openFileFromAddressNow(rt, pat, "14 Example Lane, Round Rock, TX 78664");
    const fileId = opened.fileId ?? "";
    await drop(rt, CONTRACT_LINES, fileId, "contract.pdf");
    // A payoff lender typed on the file makes the checklist ask for wire instructions too.
    const file = rt.ctx.store.files.get(rt.ctx.tenantId, fileId);
    if (file === undefined) throw new Error("no file");
    rt.ctx.store.files.put(rt.ctx.tenantId, {
      ...file,
      parties: [...file.parties, { role: "payoffLender", name: "Example Mortgage Servicing" }],
    });
    const lines = buildDropSummary(rt.ctx, fileId).checklist;
    expect(lines.find((l) => l.label === "Fully signed purchase contract")).toMatchObject({
      state: "will-tick",
    });
    expect(lines.find((l) => l.label.startsWith("Closing attendees"))).toMatchObject({
      state: "open",
      reason: "A person confirms this one.",
    });
    expect(lines.find((l) => l.label.includes("wire instructions"))?.reason).toContain(
      "Only a phone call",
    );
  });

  it("does not claim a checklist while the file has no closing date, and says why", async () => {
    const { rt, pat } = setup();
    const opened = openFileFromAddressNow(rt, pat, "14 Example Lane, Round Rock, TX 78664");
    await drop(rt, HOA_LINES, opened.fileId ?? "", "hoa.pdf");
    const summary = buildDropSummary(rt.ctx, opened.fileId ?? "");
    expect(summary.checklist).toEqual([]);
    expect(summary.notes).toEqual([
      "The checklist is built once the file has a closing date and the file starts.",
    ]);
  });

  it("explains a payoff letter on a file with no payoff lender, and never takes the lender or phone from it", async () => {
    const { rt, pat } = setup();
    const opened = openFileFromAddressNow(rt, pat, "14 Example Lane, Round Rock, TX 78664");
    const fileId = opened.fileId ?? "";
    await drop(rt, CONTRACT_LINES, fileId, "contract.pdf");
    await drop(rt, PAYOFF_LINES, fileId, "payoff.pdf");
    const summary = buildDropSummary(rt.ctx, fileId);
    expect(summary.notes).toHaveLength(1);
    expect(summary.notes[0]).toContain("no payoff lender");
    expect(rt.ctx.store.files.get(rt.ctx.tenantId, fileId)?.parties.map((p) => p.role)).toEqual([
      "buyer",
      "seller",
    ]);
    expect(JSON.stringify(rt.ctx.ledger.contacts[fileId])).not.toMatch(/phone/);
  });
});

describe("readCounts", () => {
  it("counts accepted values, and falls back to plain words for a document that was never read", () => {
    const { rt } = setup();
    expect(readCounts(rt.ctx, "doc-not-there")).toEqual({
      accepted: 0,
      total: 0,
      label: "a document",
    });
  });
});
