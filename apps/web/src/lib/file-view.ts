import type { ActivityEntry, DemoFile, DocumentReview, RequirementState } from "./demo-data";
import {
  activityStamp,
  daysBetween,
  formatCents,
  formatDayDate,
  formatShortDate,
  plural,
} from "./format";

export const REQUIREMENT_CHIPS: Record<
  RequirementState,
  { label: string; tone: "clear" | "review" | "waiting" | "info" }
> = {
  done: { label: "Done", tone: "clear" },
  review: { label: "Review", tone: "review" },
  waiting: { label: "Waiting", tone: "waiting" },
  received: { label: "Received", tone: "info" },
};

export function requirementSummary(requirements: DemoFile["requirements"]): string {
  if (requirements.length === 0) return "Checklist builds when you start the file";
  const done = requirements.filter((r) => r.state === "done").length;
  return `${done} of ${requirements.length} done`;
}

/** Past the estimate, positive. Under the estimate, negative. Whole cents only. */
export function payoffVariance(
  review: Pick<DocumentReview, "totalCents" | "estimateCents">,
): number {
  return review.totalCents - review.estimateCents;
}

/** The warning above a payoff letter, or null when nothing looks wrong. */
export function payoffWarning(review: DocumentReview, closesOn: string): string | null {
  const variance = payoffVariance(review);
  const parts: string[] = [];
  if (variance > 0) parts.push(`The amount is ${formatCents(variance)} above the estimate`);
  if (variance < 0) parts.push(`The amount is ${formatCents(-variance)} below the estimate`);
  const expiresEarly = review.goodThrough < closesOn;
  if (expiresEarly) {
    const gap = daysBetween(review.goodThrough, closesOn);
    const when = gap === 1 ? "a day before closing" : `${gap} days before closing`;
    const tail = `the letter expires ${formatShortDate(review.goodThrough)}, ${when}`;
    parts.push(
      parts.length > 0 ? `and ${tail}` : `${tail.charAt(0).toUpperCase()}${tail.slice(1)}`,
    );
  }
  return parts.length > 0 ? `${parts.join(", ")}.` : null;
}

export function readsLabel(reads: { agree: number; of: number }): {
  label: string;
  tone: "clear" | "review";
} {
  return reads.agree === reads.of
    ? { label: `${reads.agree} of ${reads.of} reads agree`, tone: "clear" }
    : { label: `${reads.agree} of ${reads.of} agree`, tone: "review" };
}

export type ActivityRow = { id: string; when: string; who: string; text: string };

/** Newest first, with "Today 6:12 am" or "Dec 16, Dana Kim" style stamps. */
export function activityRows(entries: readonly ActivityEntry[], now: string): ActivityRow[] {
  return [...entries]
    .sort((a, b) => b.at.localeCompare(a.at))
    .map((entry) => ({
      id: entry.id,
      when: activityStamp(entry.at, now),
      who: entry.actor === "assistant" ? "" : entry.actor,
      text: entry.text,
    }));
}

export function fileSubtitle(file: DemoFile): string {
  const lender = file.lender === "Cash" ? "Cash purchase" : file.lender;
  return `Buyer ${file.buyer} · Seller ${file.seller} · ${lender} · Closes ${formatDayDate(file.closesOn)}`;
}

export function documentMeta(pages: number, from: string, receivedOn: string): string {
  return `${from} · ${plural(pages, "page")} · ${formatShortDate(receivedOn)}`;
}
