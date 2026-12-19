import { describe, expect, it } from "vitest";
import config from "../../next.config";
import { INTAKE_MAX_BYTES, INTAKE_TOO_BIG_MESSAGE, intakeSizeProblem } from "./intake-limits";

const MB = 1024 * 1024;

/** "30mb" or "4.5 MB" in bytes, the way Next reads serverActions.bodySizeLimit. */
function bytesOf(limit: string | number | undefined): number {
  if (typeof limit === "number") return limit;
  const match = /^(\d+(?:\.\d+)?)\s*(b|kb|mb|gb)$/i.exec(limit ?? "");
  if (match === null) throw new Error(`Unreadable body size limit: ${String(limit)}`);
  const unit = { b: 1, kb: 1024, mb: MB, gb: 1024 * MB }[(match[2] ?? "b").toLowerCase()] ?? 1;
  return Number(match[1]) * unit;
}

describe("the New file size limit", () => {
  it("stays under the 4.5 MB request body Vercel allows", () => {
    expect(INTAKE_MAX_BYTES).toBe(4 * MB);
    expect(INTAKE_MAX_BYTES).toBeLessThan(4.5 * MB);
  });

  it("is a plain sentence that names the limit", () => {
    expect(INTAKE_TOO_BIG_MESSAGE).toBe(
      "That file is too big for this server. Use a PDF under 4 MB for now.",
    );
  });

  it("turns away a file over the limit, and takes one exactly at it", () => {
    expect(intakeSizeProblem(INTAKE_MAX_BYTES + 1)).toBe(INTAKE_TOO_BIG_MESSAGE);
    expect(intakeSizeProblem(INTAKE_MAX_BYTES)).toBeNull();
    expect(intakeSizeProblem(1)).toBeNull();
  });

  it("is smaller than what the server action accepts, so our message is the one people see", () => {
    const configured = config.experimental?.serverActions?.bodySizeLimit;
    expect(bytesOf(configured)).toBeGreaterThan(INTAKE_MAX_BYTES);
  });
});
