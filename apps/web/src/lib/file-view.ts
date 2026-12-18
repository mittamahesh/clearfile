import { activityStamp, formatDayDate, formatShortDate, plural } from "./format";
import type {
  ActivityEntry,
  FileDetail,
  RequirementRow,
  RequirementState,
} from "./workspace/types";

export const REQUIREMENT_CHIPS: Record<
  RequirementState,
  { label: string; tone: "clear" | "review" | "waiting" | "info" }
> = {
  done: { label: "Done", tone: "clear" },
  review: { label: "Review", tone: "review" },
  waiting: { label: "Waiting", tone: "waiting" },
  received: { label: "Received", tone: "info" },
};

export function requirementSummary(requirements: readonly RequirementRow[]): string {
  if (requirements.length === 0) return "Checklist builds when you start the file";
  const done = requirements.filter((r) => r.state === "done").length;
  return `${done} of ${requirements.length} done`;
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

export function fileSubtitle(
  file: Pick<FileDetail, "buyer" | "seller" | "lender" | "closesOn">,
): string {
  return `Buyer ${file.buyer} · Seller ${file.seller} · ${file.lender} · Closes ${formatDayDate(file.closesOn)}`;
}

export function documentMeta(pages: number, from: string, receivedOn: string): string {
  return `${from} · ${plural(pages, "page")} · ${formatShortDate(receivedOn)}`;
}
