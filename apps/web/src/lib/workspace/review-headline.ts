import { plural } from "../format";
import type { ReviewModel } from "./review-model";

/**
 * The one line over a document's review. It lives apart from review-model.ts, which reads the
 * viewer's clock on the server, so the review screen (a client component) can use it.
 */
export function reviewHeadline(model: ReviewModel): string {
  if (!model.read) return "Not read yet";
  const open = model.flags.filter((flag) => flag.open).length;
  const parts = [`${model.counts.accepted} of ${model.fields.length} values accepted`];
  if (model.counts.needsPerson > 0) parts.push(`${model.counts.needsPerson} for a person`);
  if (open > 0) parts.push(plural(open, "check"));
  return parts.join(" · ");
}
