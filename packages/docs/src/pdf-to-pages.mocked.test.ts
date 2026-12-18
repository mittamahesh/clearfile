import { afterEach, describe, expect, it, vi } from "vitest";

// These cases cannot be built from a real file here (a password, a hang, a page that fails),
// so the PDF library is replaced by a stub that throws or stalls on purpose.
const getDocument = vi.fn();
vi.mock("pdfjs-dist/legacy/build/pdf.mjs", () => ({
  getDocument: (opts: unknown) => getDocument(opts),
}));

const { pdfToPages, renderPageToPng, PdfLimitError, PdfReadError } = await import("./index");

const BYTES = new Uint8Array([1, 2, 3]);

function namedError(name: string): Error {
  const error = new Error("raw library text that must never reach the caller");
  error.name = name;
  return error;
}

function task(promise: Promise<unknown>) {
  return { promise, destroy: vi.fn(async () => undefined) };
}

afterEach(() => {
  getDocument.mockReset();
});

describe("pdfToPages error mapping", () => {
  it("maps a password exception to a typed password error", async () => {
    getDocument.mockReturnValue(task(Promise.reject(namedError("PasswordException"))));
    const error = await pdfToPages(BYTES).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(PdfReadError);
    expect(error).toMatchObject({ code: "password-protected" });
    expect((error as Error).message).toMatch(/password protected/);
    expect((error as Error).message).not.toMatch(/raw library/);
  });

  it("maps a format error to a corrupt-file error", async () => {
    getDocument.mockReturnValue(task(Promise.reject(namedError("FormatError"))));
    await expect(pdfToPages(BYTES)).rejects.toMatchObject({ code: "corrupt" });
  });

  it("hides any other library error behind an unreadable-file error", async () => {
    getDocument.mockReturnValue(task(Promise.reject(namedError("SomethingElse"))));
    const error = await pdfToPages(BYTES).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(PdfReadError);
    expect(error).toMatchObject({ code: "unreadable" });
    expect((error as Error).message).not.toMatch(/raw library/);
  });

  it("hides a thrown value that is not an Error", async () => {
    getDocument.mockReturnValue(task(Promise.reject("just a string")));
    await expect(pdfToPages(BYTES)).rejects.toMatchObject({ code: "unreadable" });
  });

  it("hides an error thrown while starting the library", async () => {
    getDocument.mockImplementation(() => {
      throw namedError("InvalidPDFException");
    });
    await expect(pdfToPages(BYTES)).rejects.toMatchObject({ code: "corrupt" });
  });

  it("stops and refuses when reading takes too long", async () => {
    const stalled = task(new Promise(() => undefined));
    getDocument.mockReturnValue(stalled);
    const error = await pdfToPages(BYTES, { timeoutMs: 10 }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(PdfLimitError);
    expect(error).toMatchObject({ limit: "time" });
    expect(stalled.destroy).toHaveBeenCalled();
  });

  it("marks a page that fails to read as unread instead of dropping it", async () => {
    const good = {
      getTextContent: async () => ({
        items: [
          {
            str: "A synthetic line with enough characters",
            transform: [1, 0, 0, 12, 50, 700],
            width: 200,
            height: 12,
          },
          { type: "beginMarkedContent" },
          { str: 5, transform: [1, 0, 0, 12, 50, 600] },
          { str: "no transform" },
        ],
      }),
    };
    const doc = {
      numPages: 2,
      getPage: async (n: number) => {
        if (n === 2) throw new Error("page broke");
        return good;
      },
    };
    getDocument.mockReturnValue(task(Promise.resolve(doc)));
    const result = await pdfToPages(BYTES);
    expect(result.pages[0]?.lines).toEqual(["A synthetic line with enough characters"]);
    expect(result.pages[1]).toEqual({ page: 2, lines: [], hasTextLayer: false, characterCount: 0 });
    expect(result.needsOcr).toBe(true);
    expect(result.warnings.some((w) => w.includes("Page 2 could not be read"))).toBe(true);
  });

  it("copes with items that omit width, height or part of the transform", async () => {
    const doc = {
      numPages: 1,
      getPage: async () => ({
        getTextContent: async () => ({
          items: [{ str: "Only a string and a short transform here", transform: [1] }],
        }),
      }),
    };
    getDocument.mockReturnValue(task(Promise.resolve(doc)));
    const result = await pdfToPages(BYTES);
    expect(result.pages[0]?.lines).toEqual(["Only a string and a short transform here"]);
  });

  it("ignores a failure while cleaning up the library task", async () => {
    const failing = {
      promise: Promise.reject(namedError("InvalidPDFException")),
      destroy: vi.fn(async () => {
        throw new Error("cleanup");
      }),
    };
    getDocument.mockReturnValue(failing);
    await expect(pdfToPages(BYTES)).rejects.toMatchObject({ code: "corrupt" });
    expect(failing.destroy).toHaveBeenCalled();
  });

  it("asks the library for no scripts, no fetching and no streaming", async () => {
    getDocument.mockReturnValue(task(Promise.reject(namedError("InvalidPDFException"))));
    await pdfToPages(BYTES).catch(() => undefined);
    expect(getDocument).toHaveBeenCalledWith(
      expect.objectContaining({
        enableXfa: false,
        useSystemFonts: false,
        disableFontFace: true,
        useWorkerFetch: false,
        useWasm: false,
        disableRange: true,
        disableStream: true,
        disableAutoFetch: true,
      }),
    );
  });
});

describe("renderPageToPng error mapping", () => {
  it("hides a library failure while drawing behind an unreadable-file error", async () => {
    const doc = {
      numPages: 1,
      getPage: async () => ({
        getViewport: () => ({ width: 100, height: 100 }),
        render: () => ({ promise: Promise.reject(namedError("RenderingCancelledException")) }),
      }),
    };
    getDocument.mockReturnValue(task(Promise.resolve(doc)));
    const error = await renderPageToPng(BYTES, 1).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(PdfReadError);
    expect(error).toMatchObject({ code: "unreadable" });
    expect((error as Error).message).not.toMatch(/raw library/);
  });

  it("maps a password exception to a typed password error", async () => {
    getDocument.mockReturnValue(task(Promise.reject(namedError("PasswordException"))));
    await expect(renderPageToPng(BYTES, 1)).rejects.toMatchObject({ code: "password-protected" });
  });

  it("stops and refuses when drawing takes too long", async () => {
    const stalled = task(new Promise(() => undefined));
    getDocument.mockReturnValue(stalled);
    const error = await renderPageToPng(BYTES, 1, { timeoutMs: 10 }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(PdfLimitError);
    expect(error).toMatchObject({ limit: "time" });
    expect(stalled.destroy).toHaveBeenCalled();
  });

  it("asks the library for the same safe settings as the text reader", async () => {
    getDocument.mockReturnValue(task(Promise.reject(namedError("InvalidPDFException"))));
    await renderPageToPng(BYTES, 1).catch(() => undefined);
    expect(getDocument).toHaveBeenCalledWith(
      expect.objectContaining({
        enableXfa: false,
        useSystemFonts: false,
        useWorkerFetch: false,
        disableRange: true,
        disableStream: true,
        disableAutoFetch: true,
      }),
    );
  });
});
