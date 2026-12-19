/**
 * The largest file New file takes for now. The app runs on Vercel, where a whole request body is
 * limited to about 4.5 MB, and the file travels inside the form post, so the limit is 4 MB. A
 * later change sends files straight to storage; then this goes away.
 */
export const INTAKE_MAX_BYTES = 4 * 1024 * 1024;

const MB = 1024 * 1024;

export const INTAKE_TOO_BIG_MESSAGE = `That file is too big for this server. Use a PDF under ${INTAKE_MAX_BYTES / MB} MB for now.`;

/** A plain reason when a file is over the limit, otherwise null. Browser and server both use it. */
export function intakeSizeProblem(size: number): string | null {
  return size > INTAKE_MAX_BYTES ? INTAKE_TOO_BIG_MESSAGE : null;
}
