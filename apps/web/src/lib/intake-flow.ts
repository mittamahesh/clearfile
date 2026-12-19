import { intakeSizeProblem } from "./intake-limits";

export type IntakeState =
  { phase: "idle" } | { phase: "reading"; fileName: string } | { phase: "error"; message: string };

export type IntakeEvent =
  | { type: "drop"; fileName: string; size: number }
  | { type: "paste"; text: string }
  | { type: "failed"; message: string }
  | { type: "reset" };

export const MAX_BYTES = 25 * 1024 * 1024;
const ALLOWED = [".pdf", ".doc", ".docx", ".png", ".jpg", ".jpeg", ".tif", ".tiff"];

/** Returns a plain-language reason when a file cannot be read, otherwise null. */
export function validateUpload(fileName: string, size: number): string | null {
  const lower = fileName.toLowerCase();
  if (size <= 0) return "That file is empty. Try the original from your email.";
  if (size > MAX_BYTES) return "That file is over 25 MB. Try a smaller copy or split it.";
  if (!ALLOWED.some((ext) => lower.endsWith(ext))) {
    return "We can read PDFs, Word files and photos of a contract. Try one of those.";
  }
  return null;
}

export const INITIAL_INTAKE: IntakeState = { phase: "idle" };

export function intakeReducer(_state: IntakeState, event: IntakeEvent): IntakeState {
  switch (event.type) {
    case "drop": {
      const problem = validateUpload(event.fileName, event.size) ?? intakeSizeProblem(event.size);
      return problem
        ? { phase: "error", message: problem }
        : { phase: "reading", fileName: event.fileName };
    }
    case "paste":
      return event.text.trim().length < 40
        ? { phase: "error", message: "That is too short to be a contract. Paste more of the text." }
        : { phase: "reading", fileName: "Pasted text" };
    case "failed":
      return { phase: "error", message: event.message };
    case "reset":
      return INITIAL_INTAKE;
  }
}
