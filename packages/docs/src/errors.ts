// Typed errors for PDF reading. Callers never see a raw library error.

/** The file is over a hard limit (size, pages or time). We refuse it instead of risking a crash or a hang. */
export class PdfLimitError extends Error {
  readonly limit: "bytes" | "pages" | "time";

  constructor(limit: "bytes" | "pages" | "time", message: string) {
    super(message);
    this.name = "PdfLimitError";
    this.limit = limit;
  }
}

export type PdfReadErrorCode =
  "empty" | "corrupt" | "password-protected" | "unreadable" | "page-not-found";

/** The file could not be read as a PDF. The message is plain English and safe to show a person. */
export class PdfReadError extends Error {
  readonly code: PdfReadErrorCode;

  constructor(code: PdfReadErrorCode, message: string) {
    super(message);
    this.name = "PdfReadError";
    this.code = code;
  }
}

const READ_MESSAGES: Record<PdfReadErrorCode, string> = {
  empty: "The file is empty, so there is no PDF to read.",
  corrupt: "The file is not a valid PDF, or it is damaged. Ask for a fresh copy.",
  "password-protected":
    "The PDF is password protected. Remove the password or ask for an unprotected copy.",
  unreadable: "The PDF could not be read. Ask for a fresh copy.",
  "page-not-found": "That page number is not in the PDF.",
};

export function readError(code: PdfReadErrorCode): PdfReadError {
  return new PdfReadError(code, READ_MESSAGES[code]);
}

/** Turns anything the PDF library throws into one of our two typed errors. */
export function toTypedError(error: unknown): PdfLimitError | PdfReadError {
  if (error instanceof PdfLimitError || error instanceof PdfReadError) return error;
  const name = error instanceof Error ? error.name : "";
  if (name === "PasswordException") return readError("password-protected");
  if (name === "InvalidPDFException" || name === "FormatError") return readError("corrupt");
  return readError("unreadable");
}
