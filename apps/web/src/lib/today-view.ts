import {
  CURRENT_USER,
  DEMO_NOW,
  type DemoFile,
  FILES,
  memberById,
  OVERNIGHT,
  QUEUE_ITEMS,
  type QueueItem,
} from "./demo-data";
import {
  activityStamp,
  daysBetween,
  formatDayDate,
  formatShortDate,
  greeting,
  numberWord,
  parseLocal,
  plural,
} from "./format";
import { buildQueueRows, queueCounts, rankQueue } from "./queue-view";

const CLOSING_WINDOW_DAYS = 14;

export type ClosingRow = {
  id: string;
  month: string;
  day: string;
  address: string;
  parties: string;
  tone: DemoFile["closing"]["tone"];
  label: string;
};

export type Stat = { label: string; value: number; hint: string };

function waitingCount(files: readonly DemoFile[]): number {
  return files.reduce(
    (total, file) => total + file.requirements.filter((r) => r.state === "waiting").length,
    0,
  );
}

/** Past the settlement stage, not yet closed, and nothing in the way. */
function isClearToClose(file: DemoFile): boolean {
  return file.stageIndex >= 5 && file.stageIndex < 7 && file.status.tone === "clear";
}

function openFiles(files: readonly DemoFile[], now: string): DemoFile[] {
  return files.filter((file) => daysBetween(now, file.closesOn) >= 0);
}

/** The next closings, soonest first. */
export function upcomingClosings(files: readonly DemoFile[], now: string, limit = 4): ClosingRow[] {
  return openFiles(files, now)
    .sort((a, b) => a.closesOn.localeCompare(b.closesOn))
    .slice(0, limit)
    .map((file) => ({
      id: file.id,
      month: formatShortDate(file.closesOn).slice(0, 3).toUpperCase(),
      day: String(parseLocal(file.closesOn).day),
      address: file.address,
      parties: `${file.buyer} · ${file.lender}`,
      tone: file.closing.tone,
      label: file.closing.label,
    }));
}

export function todayStats(
  files: readonly DemoFile[],
  now: string,
  items: readonly QueueItem[] = QUEUE_ITEMS,
): Stat[] {
  const counts = queueCounts(items);
  const soon = openFiles(files, now).filter(
    (file) => daysBetween(now, file.closesOn) <= CLOSING_WINDOW_DAYS,
  );
  const blocked = soon.filter((file) => file.closing.tone === "held").length;
  return [
    {
      label: "Needs you",
      value: counts.all,
      hint: `${plural(counts.approvals, "approval")}, ${plural(counts.risks, "risk")}`,
    },
    {
      label: "Closing soon",
      value: soon.length,
      hint: blocked > 0 ? `${blocked} blocked` : "None blocked",
    },
    { label: "Waiting on others", value: waitingCount(files), hint: "Follow-ups are drafted" },
    {
      label: "Clear to close",
      value: files.filter(isClearToClose).length,
      hint: "Ready to sign",
    },
  ];
}

export function buildTodayView(
  now = DEMO_NOW,
  files: readonly DemoFile[] = FILES,
  items: readonly QueueItem[] = QUEUE_ITEMS,
) {
  const closesOn = (fileId: string) => files.find((f) => f.id === fileId)?.closesOn ?? "9999-12-31";
  const ranked = rankQueue(items, closesOn);
  const rows = buildQueueRows(
    ranked,
    {
      address: (fileId) => files.find((f) => f.id === fileId)?.address ?? "Unknown file",
      closesOn,
      owner: (ownerId) => memberById(ownerId)?.name ?? "Unassigned",
    },
    now,
  );
  const first = CURRENT_USER.name.split(" ")[0] ?? CURRENT_USER.name;
  const count = rows.length;
  const dueToday = rows.filter((row) => row.dueUrgent).length;
  return {
    greeting: `${greeting(now)}, ${first}`,
    subtitle:
      count === 0
        ? "Nothing needs you right now. Everything is running on its own."
        : `${numberWord(count)} ${count === 1 ? "thing needs" : "things need"} you${dueToday > 0 ? `, ${numberWord(dueToday).toLowerCase()} due today` : ""}. Everything else is running on its own.`,
    stats: todayStats(files, now, items),
    rows,
    counts: queueCounts(items),
    closings: upcomingClosings(files, now),
    overnight: OVERNIGHT.map((event) => ({
      ...event,
      stamp: activityStamp(event.at, now).replace("Today ", ""),
    })),
    today: formatDayDate(now),
  };
}

export type TodayView = ReturnType<typeof buildTodayView>;
