import { describe, expect, it } from "vitest";
import {
  getDocument,
  getEmail,
  getFile,
  getTenant,
  listDocuments,
  listDocumentsForFile,
  listEmailEvalCases,
  listEmails,
  listEmailsInThread,
  listEvalCases,
  listFiles,
  listKindEvalCases,
  MESSY_DEMO,
} from "./index";

describe("fixtures", () => {
  it("has the Maple Title tenant and five files", () => {
    expect(getTenant().name).toBe("Maple Title");
    expect(listFiles().map((file) => file.propertyAddress)).toEqual([
      "123 Maple St",
      "48 Oak Ave",
      "77 Elm St",
      "310 Birch Ln",
      "9 Cedar Ct",
    ]);
    expect(getFile("file-123-maple").closingDate).toBe("2026-12-22");
    expect(new Date("2026-12-22T00:00:00Z").getUTCDay()).toBe(2);
  });

  it("returns documents and emails by id and rejects unknown ids", () => {
    expect(getDocument("doc-payoff-maple").kind).toBe("payoff-letter");
    expect(getEmail("email-oak-hoa").truth.fileId).toBe("file-48-oak");
    expect(() => getFile("nope")).toThrow("Unknown file");
    expect(() => getDocument("nope")).toThrow("Unknown document");
    expect(() => getEmail("nope")).toThrow("Unknown email");
  });

  it("links documents and emails to files and threads", () => {
    expect(listDocumentsForFile("file-48-oak").map((d) => d.id)).toEqual([
      "doc-hoa-oak",
      "doc-tax-oak",
      "doc-fees-oak",
    ]);
    expect(listEmailsInThread("thread-maple-wire")).toHaveLength(2);
  });

  it("shows the demo numbers in the documents", () => {
    const text = (id: string) =>
      getDocument(id)
        .pages.flatMap((page) => page.lines)
        .join("\n");
    expect(text("doc-payoff-maple")).toContain("$212,400.18");
    expect(text("doc-payoff-maple")).toContain("$38.42");
    expect(text("doc-payoff-maple")).toContain("December 21, 2026");
    expect(text("doc-fees-oak")).toContain("$358.00");
    expect(text("doc-wire-maple-changed")).toContain("4417");
    expect(text("doc-payoff-cedar")).toContain("13579?461");
  });

  it("uses only fictional contact details", () => {
    for (const email of listEmails()) {
      expect(email.from.address).toMatch(/@[a-z0-9.-]+\.(com|net)$/);
      expect(email.from.address).toContain("example.");
    }
    const everything = JSON.stringify([listDocuments(), listEmails()]);
    expect(everything).not.toMatch(/\((?!555)\d{3}\) \d{3}-\d{4}/);
  });

  it("builds the messy demo bundle from known ids", () => {
    for (const step of MESSY_DEMO.steps) {
      expect(getFile(step.fileId)).toBeDefined();
      for (const id of step.documentIds) expect(getDocument(id)).toBeDefined();
      for (const id of step.emailIds) expect(getEmail(id)).toBeDefined();
    }
  });

  it("has an evaluation set of about 35 documents with three reads each", () => {
    const cases = listEvalCases();
    expect(cases.length).toBeGreaterThanOrEqual(30);
    expect(new Set(cases.map((c) => c.id)).size).toBe(cases.length);
    expect(new Set(cases.map((c) => c.document.id)).size).toBe(cases.length);
    for (const c of cases) expect(c.reads).toHaveLength(3);
    expect(listEmailEvalCases().length).toBeGreaterThanOrEqual(12);
  });

  it("adds lien search documents that are made up and never use a real-looking contact", () => {
    const lien = listEvalCases().filter((c) =>
      ["lien-search-report", "municipal-search-response", "assessor-record"].includes(
        c.document.kind,
      ),
    );
    expect(lien.length).toBeGreaterThanOrEqual(36);
    for (const c of lien) {
      const text = c.document.pages.flatMap((page) => page.lines).join("\n");
      expect(text, c.id).toMatch(/\(fictional\)/);
      expect(text, c.id).not.toMatch(/@|https?:|\(\d{3}\) \d{3}-\d{4}|\b\d{3}-\d{2}-\d{4}\b/);
      expect(text, c.id).toMatch(/Example|Sample|Demo|Test/i);
    }
    expect(
      listKindEvalCases().filter((c) => c.expectedNote === null).length,
    ).toBeGreaterThanOrEqual(4);
  });

  it("gives every recorded email classification a real one-line summary", () => {
    const summaries = listEmailEvalCases()
      .filter((c) => c.modelAnswer.startsWith("{"))
      .map((c) => (JSON.parse(c.modelAnswer) as { summary: string }).summary);
    expect(summaries.length).toBeGreaterThanOrEqual(12);
    for (const summary of summaries) {
      expect(summary).not.toMatch(/synthetic|placeholder/i);
      expect(summary.length).toBeGreaterThan(20);
      expect(summary).not.toContain("\n");
    }
  });
});
