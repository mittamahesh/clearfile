export type IntakeState =
  | { phase: "idle" }
  | { phase: "reading"; fileName: string }
  | { phase: "ready"; fileName: string; choices: Record<string, string> }
  | { phase: "error"; message: string };

export type IntakeEvent =
  | { type: "drop"; fileName: string; size: number }
  | { type: "paste"; text: string }
  | { type: "read-done" }
  | { type: "choose"; field: string; value: string }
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

export function intakeReducer(state: IntakeState, event: IntakeEvent): IntakeState {
  switch (event.type) {
    case "drop": {
      const problem = validateUpload(event.fileName, event.size);
      return problem
        ? { phase: "error", message: problem }
        : { phase: "reading", fileName: event.fileName };
    }
    case "paste":
      return event.text.trim().length < 40
        ? { phase: "error", message: "That is too short to be a contract. Paste more of the text." }
        : { phase: "reading", fileName: "Pasted text" };
    case "read-done":
      return state.phase === "reading"
        ? { phase: "ready", fileName: state.fileName, choices: {} }
        : state;
    case "choose":
      return state.phase === "ready"
        ? { ...state, choices: { ...state.choices, [event.field]: event.value } }
        : state;
    case "reset":
      return INITIAL_INTAKE;
  }
}

/** Fields where the reads disagreed and nobody has chosen yet. */
export function unresolvedFields(
  fields: ReadonlyArray<{ label: string; choices?: string[] | undefined }>,
  choices: Record<string, string>,
): string[] {
  return fields.filter((f) => f.choices && !choices[f.label]).map((f) => f.label);
}
