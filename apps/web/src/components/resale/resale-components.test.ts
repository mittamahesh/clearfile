import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

// What is under test is what each card shows. The forms only need to render here: they are driven
// end to end in e2e/live-resale.spec.ts.
vi.mock("../../app/(app)/files/[id]/resale-actions", () => ({
  enterResaleValueAction: vi.fn(),
  readSampleResaleAction: vi.fn(),
  uploadResaleAction: vi.fn(),
}));
vi.mock("../action-form", () => ({
  ActionForm: ({ children, fields }: { children: ReactNode; fields?: Record<string, string> }) =>
    createElement("form", { "data-fields": JSON.stringify(fields ?? {}) }, children),
  SubmitButton: ({ children, disabled }: { children: ReactNode; disabled?: boolean }) =>
    createElement("button", { type: "submit", disabled }, children),
}));
vi.mock("../link-button", () => ({
  LinkButton: ({ href, children }: { href: string; children: ReactNode }) =>
    createElement("a", { href }, children),
}));

import { createDemoRuntime, enterResaleValue } from "@clearfile/workflows";
import { readSampleResale } from "../../lib/workspace/resale-commands";
import { buildResaleModel, type ResaleModel } from "../../lib/workspace/resale-model";
import { ResaleCard } from "../files/resale-card";
import { CertificateCard } from "./certificate-card";
import { ChecklistCard } from "./checklist-card";
import { EntryForm } from "./entry-form";
import { FactItem, QuoteLine } from "./fact-item";
import { FeesCard } from "./fees-card";
import { FlagsCard } from "./flags-card";
import { InsuranceCard } from "./insurance-card";
import { ResaleUpload } from "./upload-card";

const FILE = "file-123-maple";

async function demoModel(): Promise<ResaleModel> {
  const rt = createDemoRuntime({ env: {} });
  const pat = rt.actAs("processor");
  await readSampleResale(rt, pat, FILE);
  enterResaleValue(rt.ctx, pat, {
    fileId: FILE,
    path: "cert.reserves",
    value: "5.00",
    note: "Called the manager",
  });
  const record = rt.ctx.ledger.resale?.[FILE];
  if (record === undefined) throw new Error("nothing read");
  record.reading.certificate.special_assessment = {
    field: "special_assessment",
    value: null,
    quote: null,
    page: null,
    status: "unknown",
    candidates: [],
    reason: "No read found a legible value. A person must supply it.",
  };
  record.reading.certificate.foreclosure_allowed = {
    field: "foreclosure_allowed",
    value: null,
    quote: null,
    page: null,
    status: "needs-human",
    candidates: [
      {
        readIndex: 0,
        value: "yes",
        quote: "[X] Yes [X] No",
        page: 3,
        verified: false,
        problem: "the checked box is not clear in the quote",
      },
      { readIndex: 1, value: "no", quote: null, page: null, verified: true, problem: null },
    ],
    reason: "The reads disagree.",
  };
  const model = buildResaleModel(rt.ctx, FILE, pat, "2026-12-17");
  if (model === null) throw new Error("no model");
  return model;
}

const html = (node: ReturnType<typeof createElement>) => renderToStaticMarkup(node);

describe("the certificate", () => {
  it("shows each settled value with its quote and page, and each open one with what the reads said", async () => {
    const model = await demoModel();
    if (model.summary === null) throw new Error("no summary");
    const page = html(
      createElement(CertificateCard, {
        fileId: FILE,
        rows: model.certificate,
        summary: model.summary,
      }),
    );
    expect(page).toContain("Resale certificate");
    expect(page).toContain("$250.00");
    expect(page).toContain("Page 2: ");
    expect(page).toContain("Two reads agree");
    // An unknown value says unknown and that nothing was guessed.
    expect(page).toContain(">Unknown<");
    expect(page).toContain("No read found anything. Nothing was guessed.");
    // A value the reads could not settle keeps both candidates, and says which was not trusted.
    expect(page).toContain("What each read said");
    expect(page).toContain("not trusted: the checked box is not clear in the quote");
    expect(page).toContain("quote checked");
    // A person's entry says who, when and why.
    expect(page).toContain("Entered by Pat");
    expect(page).toContain("Called the manager");
    expect(page).toContain("Enter this value");
    expect(page).toContain("Correct this value");
  });

  it("shows the page's own spaced-out text beside a candidate it matched ignoring spacing", async () => {
    const model = await demoModel();
    const base = model.certificate[0] as ResaleModel["certificate"][number];
    const candidate = {
      read: 1,
      display: "$250.00",
      quote: "Regular assessment: $250.00",
      page: 2,
      trusted: true,
      problem: null,
      onPage: "Re g u la r a s s e s s m e n t : $ 250.00",
    };
    const row = { ...base, state: "needs-person" as const, candidates: [candidate] };
    const page = html(createElement("ul", null, createElement(FactItem, { fileId: FILE, row })));
    expect(page).toContain("The page prints it spaced apart");
    expect(page).toContain("Re g u la r a s s e s s m e n t");
    const plain = { ...row, candidates: [{ ...candidate, onPage: null }] };
    expect(
      html(createElement("ul", null, createElement(FactItem, { fileId: FILE, row: plain }))),
    ).not.toContain("spaced apart");
  });

  it("offers no entry form to someone who may not enter", async () => {
    const model = await demoModel();
    const row = {
      ...(model.certificate[0] as ResaleModel["certificate"][number]),
      mayEnter: false,
    };
    const page = html(createElement("ul", null, createElement(FactItem, { fileId: FILE, row })));
    expect(page).not.toContain("<details");
  });
});

describe("the entry form", () => {
  it("asks for a value and a note, and chooses yes or no from a list", async () => {
    const model = await demoModel();
    const refusal = model.certificate.find((row) => row.path === "cert.first_refusal");
    const amount = model.certificate.find((row) => row.path === "cert.regular_assessment_amount");
    const date = model.certificate.find((row) => row.path === "cert.signature_date");
    if (!refusal || !amount || !date) throw new Error("rows missing");
    const choose = html(createElement(EntryForm, { fileId: FILE, row: refusal }));
    expect(choose).toContain("<select");
    expect(choose).toContain("Why are you entering it?");
    expect(choose).toContain('name="note"');
    expect(choose).toContain("&quot;path&quot;:&quot;cert.first_refusal&quot;");
    const typed = html(createElement(EntryForm, { fileId: FILE, row: amount }));
    expect(typed).toContain('placeholder="250.00"');
    expect(html(createElement(EntryForm, { fileId: FILE, row: date }))).toContain('type="date"');
  });
});

describe("a quote", () => {
  it("shows the page and the words in quotation marks", () => {
    expect(html(createElement(QuoteLine, { quote: "Total: $1.00", page: 4 }))).toContain(
      "Page 4: ",
    );
    expect(html(createElement(QuoteLine, { quote: "Total: $1.00", page: null }))).not.toContain(
      "Page",
    );
  });
});

describe("the flags", () => {
  it("lists each flag with its evidence, and says nothing flagged only when it is true", async () => {
    const model = await demoModel();
    const page = html(createElement(FlagsCard, { flags: model.flags }));
    expect(page).toContain("Payment addresses differ between documents");
    expect(page).toContain("Verify by phone to a number you already trust");
    expect(page).toContain("PO Box 4410, Anytown, TX 75000");
    expect(page).toContain("3300 Placeholder Plaza");
    expect(page).toContain("Look at this first");
    expect(html(createElement(FlagsCard, { flags: [] }))).toContain("Nothing flagged");
  });
});

describe("the checklist", () => {
  it("says seen or not seen, and never missing", async () => {
    const model = await demoModel();
    const page = html(createElement(ChecklistCard, { checklist: model.checklist }));
    expect(page).toContain("5 of 7 seen");
    expect(page).toContain("Not seen in this package");
    expect(page).not.toMatch(/missing/i);
  });
});

describe("the fees", () => {
  it("shows each fee and the total only when it can be added", async () => {
    const model = await demoModel();
    const page = html(createElement(FeesCard, { fileId: FILE, fees: model.fees }));
    expect(page).toContain("Total $375.00");
    expect(page).toContain("Fee 3");
    const none = html(
      createElement(FeesCard, {
        fileId: FILE,
        fees: {
          rows: [],
          total: null,
          reason: "No itemised fees were read, so there is no total.",
        },
      }),
    );
    expect(none).toContain("No total");
    expect(none).toContain("no total");
  });
});

describe("the insurance table", () => {
  it("marks the expired policy and the one ending soon", async () => {
    const model = await demoModel();
    const page = html(createElement(InsuranceCard, { fileId: FILE, model }));
    expect(page).toContain("Insurance policies and whether each is in force");
    expect(page).toContain("Expired");
    expect(page).toContain("Ends soon");
    expect(page).toContain("In force");
    expect(page).toContain("Property");
    expect(page).toContain("GL-0001234");
  });

  it("says no policy was read without saying there is none", () => {
    const page = html(
      createElement(InsuranceCard, {
        fileId: FILE,
        model: { insured: null, insuranceDate: null, policies: [] },
      }),
    );
    expect(page).toContain(
      "No policy was read from this package. That does not mean there is none.",
    );
  });
});

describe("the door on the file page", () => {
  it("offers to read a package, or to open the one that was read", () => {
    const fresh = html(createElement(ResaleCard, { fileId: FILE, read: false, flags: null }));
    expect(fresh).toContain("Not read yet");
    expect(fresh).toContain(`href="/files/${FILE}/resale"`);
    expect(fresh).toContain("Read a resale package");
    const read = html(createElement(ResaleCard, { fileId: FILE, read: true, flags: 3 }));
    expect(read).toContain("3 to check");
    expect(read).toContain("Open the resale package");
    expect(html(createElement(ResaleCard, { fileId: FILE, read: true, flags: 0 }))).toContain(
      "Nothing flagged",
    );
  });
});

describe("the upload", () => {
  it("takes a PDF in a live workspace, with the limits and the privacy notice", () => {
    const page = html(
      createElement(ResaleUpload, { fileId: FILE, mode: "upload", replaces: false }),
    );
    expect(page).toContain('type="file"');
    expect(page).toContain("up to 4 MB");
    expect(page).toContain("Upload and read");
    expect(page).not.toContain("replaces this one");
    const again = html(
      createElement(ResaleUpload, { fileId: FILE, mode: "upload", replaces: true }),
    );
    expect(again).toContain("Read another package");
    expect(again).toContain("replaces this one");
  });

  it("reads the made-up sample in the demo", () => {
    const page = html(
      createElement(ResaleUpload, { fileId: FILE, mode: "sample", replaces: false }),
    );
    expect(page).toContain("Read the sample package");
    expect(page).not.toContain('type="file"');
    expect(
      html(createElement(ResaleUpload, { fileId: FILE, mode: "sample", replaces: true })),
    ).toContain("Read the sample again");
  });
});
