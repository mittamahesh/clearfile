import { startFile } from "@clearfile/workflows";
import * as fc from "fast-check";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DAILY_LIMIT_MESSAGE, resetSpendLedger } from "../auth/spend-limit";
import { dropPdf, openFileFromAddressNow } from "./drop-commands";
import { BAD_PARTS_MESSAGE, parseBundleChoice } from "./drop-plan";
import { CONTRACT_LINES, HOA_LINES, MENU_LINES, PAYOFF_LINES, STACK } from "./drop-stack";
import { liveRuntime, makePdf, StackTransport, TAX_BILL_LINES } from "./test-pdf";

beforeEach(() => resetSpendLedger());
afterEach(() => {
  vi.unstubAllEnvs();
  resetSpendLedger();
});

// A made-up PDF of four documents, one page each: a payoff letter, an HOA statement, a tax bill and
// a cafe menu. The scripted model says each page starts a new document.
const PAGES = [PAYOFF_LINES, HOA_LINES, TAX_BILL_LINES, MENU_LINES];
const KINDS = ["payoff-letter", "hoa-statement", "tax-bill", "other"];
const bundleAnswer = (firsts: string[]) =>
  firsts.map((_, i) => ({
    kind: KINDS[i] ?? "other",
    label: ["payoff letter", "HOA statement", "tax bill", "cafe menu"][i] ?? "document",
    startsNewDocument: true,
  }));

function setup(pages: string[][] = PAGES, answer = bundleAnswer) {
  const transport = new StackTransport(STACK, answer);
  const rt = liveRuntime(transport);
  const pat = rt.actAs("processor");
  const file = openFileFromAddressNow(rt, pat, "14 Example Lane, Round Rock, TX 78664");
  return { rt, transport, pat, fileId: file.fileId ?? "", pages };
}

const bytesOf = (pages: string[][]) => makePdf(pages);

describe("a PDF that holds several documents", () => {
  it("is offered back to the person, with nothing read and one attempt counted", async () => {
    vi.stubEnv("AI_UPLOADS_PER_DAY", "1");
    const { rt, transport, pat, fileId } = setup();
    const result = await dropPdf(rt, pat, {
      fileId,
      fileName: "bundle.pdf",
      bytes: await bytesOf(PAGES),
    });
    expect(result.status).toBe("offer");
    expect(result.message).toContain("This PDF looks like 4 documents:");
    expect(result.message).toContain("payoff letter (p 1), HOA statement (p 2)");
    expect(result.message.endsWith("Read them?")).toBe(true);
    expect(result.offer).toEqual({
      pageCount: 4,
      parts: [
        { label: "payoff letter", pages: [1] },
        { label: "HOA statement", pages: [2] },
        { label: "tax bill", pages: [3] },
        { label: "cafe menu", pages: [4] },
      ],
    });
    // Nothing was read or filed, and the one daily attempt was the look, not four readings.
    expect(transport.bundleChecks).toBe(1);
    expect(transport.kindChecks + transport.reads).toBe(0);
    expect(rt.ctx.store.documents.list(rt.ctx.tenantId).filter((d) => d.fileId === fileId)).toEqual(
      [],
    );
    expect(
      await dropPdf(rt, pat, { fileId, fileName: "b.pdf", bytes: await bytesOf(PAGES) }),
    ).toEqual({ status: "refused", message: DAILY_LIMIT_MESSAGE });
  });

  it("leaves a blank page out without treating it as a scan, and offers the other pages", async () => {
    const { rt, transport, pat, fileId } = setup([...PAGES, []], (firsts) =>
      firsts.map((_, i) => ({
        kind: KINDS[i] ?? "other",
        label: ["payoff letter", "HOA statement", "tax bill", "cafe menu"][i] ?? "document",
        startsNewDocument: true,
      })),
    );
    const result = await dropPdf(rt, pat, {
      fileId,
      fileName: "bundle.pdf",
      bytes: await bytesOf([PAYOFF_LINES, [], HOA_LINES, TAX_BILL_LINES, MENU_LINES]),
    });
    expect(result.status).toBe("offer");
    expect(result.message).toContain("1 blank page will be left out.");
    expect(result.offer?.parts.map((part) => part.pages)).toEqual([[1], [3], [4], [5]]);
    // No picture of the blank page was made or sent.
    const sentPictures = transport.requests.filter((request) =>
      request.messages.some((m) => typeof m.content !== "string"),
    );
    expect(sentPictures).toEqual([]);
  });

  it("is read part by part, each by the reader of its own kind, when the person says so", async () => {
    const { rt, transport, pat, fileId } = setup();
    const bytes = await bytesOf(PAGES);
    const choice = JSON.stringify([[1], [2], [3], [4]]);
    const result = await dropPdf(rt, pat, { fileId, fileName: "bundle.pdf", bytes, choice });
    expect(result.status).toBe("needs-person");
    expect(result.details).toHaveLength(4);
    expect(result.details?.[0]).toMatch(/^bundle\.pdf \(p 1\): Read as Payoff letter: 7 of 7/);
    expect(result.details?.[1]).toMatch(/\(p 2\): Read as HOA statement: 4 of 4/);
    expect(result.details?.[2]).toMatch(/\(p 3\): Read as Tax bill: 3 of 3/);
    expect(result.details?.[3]).toMatch(/\(p 4\): Needs a person\./);
    // Each part had its own type check, and the three readable ones their three reads. The person's
    // choice never asks the assistant to look for documents again.
    expect(transport.bundleChecks).toBe(0);
    expect(transport.kindChecks).toBe(4);
    expect(transport.reads).toBe(3 * 3);
    const docs = rt.ctx.store.documents.list(rt.ctx.tenantId).filter((d) => d.fileId === fileId);
    expect(docs.map((d) => rt.ctx.ledger.docMeta[d.id]?.upload?.fileName).sort()).toEqual([
      "bundle.pdf (p 1)",
      "bundle.pdf (p 2)",
      "bundle.pdf (p 3)",
      "bundle.pdf (p 4)",
    ]);
  });

  it("counts every part against the daily limit and stops reading at the limit", async () => {
    vi.stubEnv("AI_UPLOADS_PER_DAY", "3");
    const { rt, transport, pat, fileId } = setup();
    const choice = JSON.stringify([[1], [2], [3], [4]]);
    const result = await dropPdf(rt, pat, {
      fileId,
      fileName: "bundle.pdf",
      bytes: await bytesOf(PAGES),
      choice,
    });
    // This request's first attempt covers part 1; parts 2 and 3 are counted; part 4 is over the limit.
    expect(result.details?.[3]).toContain(DAILY_LIMIT_MESSAGE);
    expect(result.details?.slice(0, 3).join(" ")).not.toContain(DAILY_LIMIT_MESSAGE);
    expect(transport.kindChecks).toBe(3);
  });

  it("lets a contract in the bundle make the file, and sends the parts that came before it again", async () => {
    const transport = new StackTransport(STACK);
    const rt = liveRuntime(transport);
    const pat = rt.actAs("processor");
    const pages = [PAYOFF_LINES, CONTRACT_LINES];
    const result = await dropPdf(rt, pat, {
      fileId: null,
      fileName: "closing.pdf",
      bytes: await bytesOf(pages),
      choice: JSON.stringify([[1], [2]]),
    });
    expect(result.status).toBe("read");
    expect(result.created).toBe(true);
    expect(result.fileId).toBeDefined();
    expect(result.details?.every((line) => line.includes("Read as"))).toBe(true);
    expect(startFile(rt.ctx, pat, result.fileId ?? "").ok).toBe(true);
  });

  it("hands back the parts that still wait for a file when no part is a contract", async () => {
    const transport = new StackTransport(STACK);
    const rt = liveRuntime(transport);
    const result = await dropPdf(rt, rt.actAs("processor"), {
      fileId: null,
      fileName: "papers.pdf",
      bytes: await bytesOf([PAYOFF_LINES, HOA_LINES]),
      choice: JSON.stringify([[1], [2]]),
    });
    expect(result).toMatchObject({ status: "deferred", remaining: [[1], [2]] });
  });

  it("reads it as one document when the person says so, without looking for documents again", async () => {
    const { rt, transport, pat, fileId } = setup();
    const result = await dropPdf(rt, pat, {
      fileId,
      fileName: "bundle.pdf",
      bytes: await bytesOf(PAGES),
      choice: "whole",
    });
    expect(transport.bundleChecks).toBe(0);
    expect(transport.kindChecks).toBe(1);
    expect(result.details).toBeUndefined();
  });

  it("does not offer anything when the assistant finds one document, or cannot tell", async () => {
    const one = setup(PAGES, (firsts) =>
      firsts.map(() => ({ kind: "other", label: "memo", startsNewDocument: false })),
    );
    const single = await dropPdf(one.rt, one.pat, {
      fileId: one.fileId,
      fileName: "memo.pdf",
      bytes: await bytesOf(PAGES),
    });
    expect(single.status).not.toBe("offer");
    expect(one.transport.bundleChecks).toBe(1);
    const broken = setup(PAGES, () => {
      throw new Error("the scripted model is down");
    });
    const failed = await dropPdf(broken.rt, broken.pat, {
      fileId: broken.fileId,
      fileName: "memo.pdf",
      bytes: await bytesOf(PAGES),
    });
    expect(failed.status).not.toBe("offer");
  });

  it("never asks about a one-page PDF, and never offers a PDF with scanned pages", async () => {
    const one = setup();
    await dropPdf(one.rt, one.pat, {
      fileId: one.fileId,
      fileName: "payoff.pdf",
      bytes: await bytesOf([PAYOFF_LINES]),
    });
    expect(one.transport.bundleChecks).toBe(0);
    const scan = setup();
    await dropPdf(scan.rt, scan.pat, {
      fileId: scan.fileId,
      fileName: "scan.pdf",
      bytes: await bytesOf([PAYOFF_LINES, null as unknown as string[]]),
    });
    expect(scan.transport.bundleChecks).toBe(0);
  });

  it("refuses a choice of pages that does not fit the PDF, and reads nothing", async () => {
    const { rt, transport, pat, fileId } = setup();
    const bytes = await bytesOf(PAGES);
    for (const choice of ["[[9]]", "[[1],[1]]", "nope", "[]", "[[]]"]) {
      expect(await dropPdf(rt, pat, { fileId, fileName: "b.pdf", bytes, choice })).toEqual({
        status: "refused",
        message: BAD_PARTS_MESSAGE,
      });
    }
    expect(transport.kindChecks + transport.reads).toBe(0);
  });
});

describe("parseBundleChoice", () => {
  it("accepts nothing, whole, or page groups inside the PDF", () => {
    expect(parseBundleChoice("", 4, 8)).toBeNull();
    expect(parseBundleChoice("whole", 4, 8)).toBe("whole");
    expect(parseBundleChoice("[[2,1],[4]]", 4, 8)).toEqual([[1, 2], [4]]);
  });

  it("rejects too many groups, pages outside the PDF, repeats, and anything else", () => {
    expect(parseBundleChoice("[[1],[2],[3]]", 4, 2)).toBe("bad");
    expect(parseBundleChoice('[["1"]]', 4, 8)).toBe("bad");
    expect(parseBundleChoice("[[1.5]]", 4, 8)).toBe("bad");
    expect(parseBundleChoice("[[0]]", 4, 8)).toBe("bad");
    expect(parseBundleChoice("{}", 4, 8)).toBe("bad");
    expect(parseBundleChoice("[1]", 4, 8)).toBe("bad");
  });

  it("only ever returns pages that are in the PDF, once each", () => {
    fc.assert(
      fc.property(
        fc.array(fc.array(fc.integer({ min: -2, max: 12 }), { maxLength: 6 }), { maxLength: 9 }),
        fc.integer({ min: 1, max: 10 }),
        (groups, count) => {
          const parsed = parseBundleChoice(JSON.stringify(groups), count, 8);
          if (parsed === "bad" || parsed === null || parsed === "whole") return;
          const pages = parsed.flat();
          expect(new Set(pages).size).toBe(pages.length);
          expect(pages.every((page) => page >= 1 && page <= count)).toBe(true);
          expect(parsed.length).toBeLessThanOrEqual(8);
        },
      ),
    );
  });
});
