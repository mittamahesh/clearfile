import { RecordedTransport, type ResaleReading, readResalePackage } from "@clearfile/ai";
import { buildResalePackage, type ResalePackageOptions } from "@clearfile/fixtures";
import { demoResalePackage, recordResaleReads } from "./demo-recordings";
import { buildFacts, type Fact, type FactState, type ResaleFacts } from "./resale-facts";
import type { ResaleRecord } from "./state";

/** A fact with only what a check looks at. */
export function fact(
  value: string | null,
  extra: Partial<Fact> & { state?: FactState } = {},
): Fact {
  return {
    path: "x",
    label: "Value",
    value,
    state: value === null ? "unknown" : "accepted",
    quote: value === null ? null : `Printed: ${value}`,
    page: value === null ? null : 3,
    reason: "",
    candidates: [],
    entry: null,
    ...extra,
  };
}

/** The demo's package, read through its recorded answers. */
export async function demoReading(): Promise<{ reading: ResaleReading; pages: string[][] }> {
  const transport = new RecordedTransport();
  recordResaleReads(transport);
  const { pages } = demoResalePackage();
  const reading = await readResalePackage(
    { id: "resale-package", pages: pages.map((lines, index) => ({ page: index + 1, lines })) },
    transport,
  );
  return { reading, pages };
}

export async function demoFacts(): Promise<{
  facts: ResaleFacts;
  pages: string[][];
  record: ResaleRecord;
}> {
  const { reading, pages } = await demoReading();
  const record: ResaleRecord = {
    fileId: "file-x",
    fileName: "package.pdf",
    readAt: "2026-12-17T09:00:00.000Z",
    readBy: "user-x",
    pages,
    scanPages: [],
    reading,
    edits: {},
  };
  return { facts: buildFacts(record), pages, record };
}

export { buildResalePackage, type ResalePackageOptions };
