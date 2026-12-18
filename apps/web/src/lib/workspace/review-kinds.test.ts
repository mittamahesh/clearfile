import { describe, expect, it } from "vitest";
import { documentName } from "./documents";
import { buildFileDetail } from "./file-model";
import { buildReviewModel } from "./review-model";
import { liveRuntime, makePdf, ScriptedTransport } from "./test-pdf";
import { uploadPdf } from "./upload";

// Made-up lines, in the shape of a lien search report and a reply from a city or county office.
const LIEN_LINES = [
  "COMBINED MUNICIPAL LIEN SEARCH REPORT (fictional)",
  "Property address: 100 Test Lane, Exampleville, ST 00000",
  "PERMITS",
  "NO OPEN PERMITS",
  "SPECIAL ASSESSMENTS",
  "NONE",
];
const REPLY_LINES = [
  "EXAMPLE COUNTY CODE ENFORCEMENT DIVISION (fictional)",
  "Re: Parcel 00-00-00-0000-0000-0000, 100 Test Lane, Exampleville, ST 00000",
  "Our records show no open code violations or liens for this parcel.",
  "Balance due: $0.00",
];
const FILE = "file-123-maple";
const lienAnswers = () => ({
  permit_status: { value: "no-open-permits", quote: "PERMITS\nNO OPEN PERMITS", page: 1 },
  special_assessment_status: { value: "none", quote: "SPECIAL ASSESSMENTS\nNONE", page: 1 },
});

async function upload(kind: string, lines: string[], answers: () => Record<string, unknown>) {
  const rt = liveRuntime(new ScriptedTransport(answers, { kind }));
  const bytes = await makePdf([lines]);
  const result = await uploadPdf(rt, rt.actAs("processor"), {
    fileId: FILE,
    kind,
    fileName: "search.pdf",
    bytes,
  });
  const doc = rt.ctx.store.documents
    .list(rt.ctx.tenantId)
    .find((d) => d.id.startsWith("doc-upload-"));
  return { rt, result, id: doc?.id ?? "", doc };
}

describe("the three new kinds on a file", () => {
  it("shows a lien search report with its choices in plain words", async () => {
    const { rt, id, doc } = await upload("lien-search-report", LIEN_LINES, lienAnswers);
    expect(doc?.kind).toBe("lien-search-report");
    const review = buildReviewModel(rt.ctx, id);
    expect(review?.title).toBe("search.pdf");
    const permits = review?.fields.find((f) => f.key === "permit_status");
    expect(permits).toMatchObject({
      label: "Permits",
      type: "choice",
      status: "accepted",
      value: "no-open-permits",
      display: "No open permits",
    });
    expect(review?.fields.find((f) => f.key === "special_assessment_status")?.display).toBe(
      "No special assessments",
    );
    // What is not on the page stays unknown, never an empty answer.
    expect(review?.fields.find((f) => f.key === "utility_status")).toMatchObject({
      status: "unknown",
      display: "Unknown",
    });
  });

  it("offers every answer of a choice, so a person picks one in plain words", async () => {
    const { rt, id } = await upload("lien-search-report", LIEN_LINES, () => ({}));
    const permits = buildReviewModel(rt.ctx, id)?.fields.find((f) => f.key === "permit_status");
    expect(permits?.resolvable).toBe(true);
    expect(permits?.options).toEqual([
      { value: "no-open-permits", label: "No open permits" },
      { value: "open-or-expired-permits", label: "Open or expired permits" },
    ]);
    // Fields that are not a choice offer none.
    const address = buildReviewModel(rt.ctx, id)?.fields.find((f) => f.key === "property_address");
    expect(address?.options).toEqual([]);
  });

  it("shows what each read said in plain words when a person must choose", async () => {
    const disagree = new ScriptedTransport(
      (read) => ({
        permit_status:
          read === 1
            ? { value: "open-or-expired-permits", quote: "PERMITS\nNO OPEN PERMITS", page: 1 }
            : { value: "no-open-permits", quote: "PERMITS\nNO OPEN PERMITS", page: 1 },
      }),
      { kind: "lien-search-report" },
    );
    const rt = liveRuntime(disagree);
    await uploadPdf(rt, rt.actAs("processor"), {
      fileId: FILE,
      kind: "lien-search-report",
      fileName: "search.pdf",
      bytes: await makePdf([LIEN_LINES]),
    });
    const id = rt.ctx.store.documents
      .list(rt.ctx.tenantId)
      .find((d) => d.id.startsWith("doc-upload-"))?.id;
    const permits = buildReviewModel(rt.ctx, id ?? "")?.fields.find(
      (f) => f.key === "permit_status",
    );
    expect(permits?.status).toBe("needs-human");
    expect(permits?.display).toBe("Unknown");
    expect(permits?.candidates.map((c) => c.display)).toContain("No open permits");
  });

  it("reads a city or county reply and shows its finding in plain words", async () => {
    const { rt, id, doc } = await upload("municipal-search-response", REPLY_LINES, () => ({
      finding: {
        value: "none-found",
        quote: "Our records show no open code violations or liens for this parcel.",
        page: 1,
      },
    }));
    expect(doc?.kind).toBe("municipal-search-response");
    const finding = buildReviewModel(rt.ctx, id)?.fields.find((f) => f.key === "finding");
    expect(finding).toMatchObject({ status: "accepted", display: "Nothing found" });
  });

  it("lists an assessor record on the file as a readable document", async () => {
    const { rt, id, doc } = await upload(
      "assessor-record",
      ["Owner: Sample Family Trust", "Parcel ID: 00-00-00-0000-0000-0000"],
      () => ({}),
    );
    expect(doc?.kind).toBe("assessor-record");
    const row = buildFileDetail(rt.ctx, FILE)?.documents.find((d) => d.id === id);
    expect(row).toMatchObject({ name: "search.pdf", readable: true, read: true });
  });

  it("names each kind sensibly when it has no file name of its own", () => {
    const named = (kind: "lien-search-report" | "municipal-search-response" | "assessor-record") =>
      documentName({ id: "d", tenantId: "t", fileId: "f", kind, pages: [] });
    expect(named("lien-search-report")).toBe("Lien search report");
    expect(named("municipal-search-response")).toBe("City or county reply");
    expect(named("assessor-record")).toBe("Assessor record");
  });
});
