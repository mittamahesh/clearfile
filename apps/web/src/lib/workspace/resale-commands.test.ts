import type { ModelRequest, ModelResponse, ModelTransport } from "@clearfile/ai";
import { buildResalePackage, resalePackageAnswer } from "@clearfile/fixtures";
import { createDemoRuntime, type DemoRuntime, resaleOf } from "@clearfile/workflows";
import { describe, expect, it } from "vitest";
import { INTAKE_MAX_BYTES } from "../intake-limits";
import {
  DEMO_ONLY_RESALE_MESSAGE,
  enterResaleEntry,
  RESALE_LIVE_OFF_MESSAGE,
  readSampleResale,
  uploadResalePackage,
} from "./resale-commands";
import { checkResaleChoice, RESALE_HELP, RESALE_TOO_BIG_MESSAGE } from "./resale-rules";
import { makePdf } from "./test-pdf";
import { NOT_PDF_MESSAGE, UNEXPECTED_MESSAGE } from "./upload-prepare";
import { MAX_UPLOAD_PAGES } from "./upload-rules";

const FILE = "file-123-maple";
const options = { propertyExpires: "2020-06-30" };

/** A model that answers every read of a resale package with the careful answer for the made-up one. */
class ResaleTransport implements ModelTransport {
  requests: ModelRequest[] = [];
  constructor(private readonly text: string | Error) {}
  async complete(request: ModelRequest): Promise<ModelResponse> {
    this.requests.push(request);
    if (this.text instanceof Error) throw this.text;
    return { text: this.text, usage: { inputTokens: 1, outputTokens: 1 } };
  }
}

const fixture = buildResalePackage(options);
const answer = JSON.stringify(resalePackageAnswer(fixture, options));

function live(transport: ModelTransport = new ResaleTransport(answer)): DemoRuntime {
  return { ...createDemoRuntime({ env: {} }), mode: "live", transport };
}
const upload = (rt: DemoRuntime, bytes: Uint8Array, role: "processor" | "client" = "processor") =>
  uploadResalePackage(rt, rt.actAs(role), {
    fileId: FILE,
    fileName: "pkg.pdf",
    bytes,
    person: null,
  });

describe("uploadResalePackage", () => {
  it("reads a real PDF twice and keeps the reading on the file", async () => {
    const transport = new ResaleTransport(answer);
    const rt = live(transport);
    const result = await upload(rt, await makePdf(fixture.pages));
    expect(result).toMatchObject({ ok: true, message: expect.stringMatching(/^Read twice\./) });
    expect(transport.requests).toHaveLength(2);
    const record = resaleOf(rt.ctx, FILE);
    expect(record?.fileName).toBe("pkg.pdf");
    expect(record?.pages).toHaveLength(fixture.pages.length);
    expect(record?.reading.certificate.regular_assessment_amount).toMatchObject({
      status: "accepted",
      value: "250.00",
    });
  });

  it("turns a package over 4 MB away in plain words, before reading it, and keeps nothing", async () => {
    const transport = new ResaleTransport(answer);
    const rt = live(transport);
    const result = await upload(rt, new Uint8Array(INTAKE_MAX_BYTES + 1));
    expect(result).toEqual({ ok: false, message: RESALE_TOO_BIG_MESSAGE });
    expect(RESALE_TOO_BIG_MESSAGE).toContain("over 4 MB");
    expect(RESALE_TOO_BIG_MESSAGE).toContain("Split the package");
    expect(transport.requests).toHaveLength(0);
    expect(resaleOf(rt.ctx, FILE)).toBeUndefined();
  });

  it("says plainly when a package has too many pages", async () => {
    const rt = live();
    const result = await upload(
      rt,
      await makePdf(Array.from({ length: MAX_UPLOAD_PAGES + 1 }, () => ["Page"])),
    );
    expect(result.ok).toBe(false);
    expect(result.message).toContain(`more than ${MAX_UPLOAD_PAGES} pages`);
    expect(result.message).toContain("Split the package");
    expect(resaleOf(rt.ctx, FILE)).toBeUndefined();
  });

  it("holds a package with too many scanned pages, keeping nothing", async () => {
    const rt = live();
    const result = await upload(rt, await makePdf(Array.from({ length: 12 }, () => null)));
    expect(result.ok).toBe(false);
    expect(result.message).toContain("Split the package");
    expect(resaleOf(rt.ctx, FILE)).toBeUndefined();
  });

  it("refuses an empty file, a file that is not a PDF, and a demo workspace", async () => {
    const rt = live();
    expect((await upload(rt, new Uint8Array(0))).ok).toBe(false);
    expect(await upload(rt, new TextEncoder().encode("not a pdf at all"))).toEqual({
      ok: false,
      message: NOT_PDF_MESSAGE,
    });
    const demo = createDemoRuntime({ env: {} });
    expect(await upload(demo, await makePdf(fixture.pages))).toEqual({
      ok: false,
      message: RESALE_LIVE_OFF_MESSAGE,
    });
  });

  it("refuses a person who may not upload, and a file that is not there", async () => {
    const rt = live();
    const pdf = await makePdf(fixture.pages);
    expect((await upload(rt, pdf, "client")).message).toContain("cannot upload documents");
    const missing = await uploadResalePackage(rt, rt.actAs("processor"), {
      fileId: "nope",
      fileName: "x.pdf",
      bytes: pdf,
    });
    expect(missing).toEqual({ ok: false, message: "That file was not found." });
  });

  it("keeps nothing and says so when the AI service does not answer", async () => {
    const rt = live(new ResaleTransport(new Error("down")));
    const result = await upload(rt, await makePdf(fixture.pages));
    expect(result.ok).toBe(false);
    expect(result.message).toContain("did not answer");
    expect(resaleOf(rt.ctx, FILE)).toBeUndefined();
  });

  it("never throws: an unexpected failure is a plain sentence", async () => {
    const rt = live();
    const broken = { ...rt, ctx: undefined } as unknown as DemoRuntime;
    expect(await upload(broken, await makePdf(fixture.pages))).toEqual({
      ok: false,
      message: UNEXPECTED_MESSAGE,
    });
  });
});

describe("readSampleResale", () => {
  it("reads the made-up package in the demo", async () => {
    const rt = createDemoRuntime({ env: {} });
    const result = await readSampleResale(rt, rt.actAs("processor"), FILE);
    expect(result).toMatchObject({ ok: true });
    expect(resaleOf(rt.ctx, FILE)?.fileName).toContain("made up");
  });

  it("is not available in a live workspace, and checks the person and the file", async () => {
    const rt = createDemoRuntime({ env: {} });
    expect(
      await readSampleResale({ ...rt, workspace: "live" }, rt.actAs("processor"), FILE),
    ).toEqual({
      ok: false,
      message: DEMO_ONLY_RESALE_MESSAGE,
    });
    expect((await readSampleResale(rt, rt.actAs("client"), FILE)).ok).toBe(false);
    expect((await readSampleResale(rt, rt.actAs("processor"), "nope")).ok).toBe(false);
  });
});

describe("enterResaleEntry", () => {
  it("saves a value in words and refuses in words", async () => {
    const rt = createDemoRuntime({ env: {} });
    const pat = rt.actAs("processor");
    await readSampleResale(rt, pat, FILE);
    const input = { fileId: FILE, path: "cert.reserves", value: "5.00", note: "Read it myself" };
    expect(enterResaleEntry(rt, pat, input)).toEqual({
      ok: true,
      message: "Saved. The value is yours now, with your note on the audit trail.",
    });
    expect(enterResaleEntry(rt, pat, { ...input, note: "" })).toMatchObject({ ok: false });
  });
});

describe("the size check in the browser", () => {
  it("agrees with the server and stays quiet about a good or missing file", () => {
    expect(checkResaleChoice({ size: INTAKE_MAX_BYTES + 1 })).toBe(RESALE_TOO_BIG_MESSAGE);
    expect(checkResaleChoice({ size: INTAKE_MAX_BYTES })).toBeNull();
    expect(checkResaleChoice({ size: 0 })).toBeNull();
    expect(checkResaleChoice(undefined)).toBeNull();
    expect(RESALE_HELP).toContain("4 MB");
  });
});
