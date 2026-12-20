import {
  buildResalePackage,
  type ResalePackageOptions,
  resalePackageAnswer,
} from "@clearfile/fixtures";
import { RecordedTransport } from "./recorded-transport";
import { buildResaleRequest, RESALE_VARIANTS } from "./resale-prompts";
import type { ModelTransport } from "./types";

/** The made-up package as the reader gets it, and a transport that answers both reads with `answer`. */
export function resaleCase(options: ResalePackageOptions = {}) {
  const fixture = buildResalePackage(options);
  const input = {
    id: "package-test",
    pages: fixture.pages.map((lines, index) => ({ page: index + 1, lines })),
  };
  const answer = resalePackageAnswer(fixture, options);
  const transportFor = (answers: readonly unknown[]): ModelTransport => {
    const transport = new RecordedTransport();
    RESALE_VARIANTS.forEach((variant, index) => {
      transport.record(buildResaleRequest(input, variant), JSON.stringify(answers[index]));
    });
    return transport;
  };
  return { fixture, input, answer, transportFor };
}
