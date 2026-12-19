import type { Role } from "@clearfile/core";
import { UNKNOWN_CLOSING } from "./closing";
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
import type { FileCard, OvernightEvent, QueueItem, StatusTone } from "./workspace/types";

const CLOSING_WINDOW_DAYS = 14;

export type ClosingRow = {
  id: string;
  month: string;
  day: string;
  address: string;
  parties: string;
  tone: StatusTone;
  label: string;
};

export type Stat = { label: string; value: number; hint: string };

/** What an item needs from the person acting: their own role's items, or all of them for a manager. */
export function isMine(item: QueueItem, role: Role): boolean {
  return role === "manager" || item.ownerRole === role;
}

function openFiles(files: readonly FileCard[], now: string): FileCard[] {
  return files.filter(
    (file) =>
      file.closesOn !== UNKNOWN_CLOSING &&
      daysBetween(now, file.closesOn) >= 0 &&
      file.stageIndex < 7,
  );
}

/** The next closings, soonest first. */
export function upcomingClosings(files: readonly FileCard[], now: string, limit = 4): ClosingRow[] {
  return openFiles(files, now)
    .sort((a, b) => a.closesOn.localeCompare(b.closesOn))
    .slice(0, limit)
    .map((file) => ({
      id: file.id,
      month: formatShortDate(file.closesOn).slice(0, 3).toUpperCase(),
      day: String(parseLocal(file.closesOn).day),
      address: file.address,
      parties: `${file.buyer} · ${file.lender}`,
      tone: file.status.tone,
      label: file.status.label,
    }));
}

export function todayStats(
  files: readonly FileCard[],
  now: string,
  items: readonly QueueItem[],
  role: Role,
): Stat[] {
  const mine = items.filter((item) => isMine(item, role));
  const counts = queueCounts(mine);
  const soon = openFiles(files, now).filter(
    (file) => daysBetween(now, file.closesOn) <= CLOSING_WINDOW_DAYS,
  );
  const blocked = soon.filter((file) => file.status.tone === "held").length;
  return [
    {
      label: "Needs you",
      value: counts.all,
      hint: `${plural(counts.approvals, "decision")}, ${plural(counts.risks, "risk")}`,
    },
    {
      label: "Closing soon",
      value: soon.length,
      hint: blocked > 0 ? `${blocked} blocked` : "None blocked",
    },
    {
      label: "Waiting on others",
      value: files.reduce((total, file) => total + file.waiting, 0),
      hint: "Follow-ups are drafted",
    },
    {
      label: "Clear to close",
      value: files.filter(
        (file) => file.stageIndex >= 5 && file.stageIndex < 7 && file.status.tone === "clear",
      ).length,
      hint: "Ready to sign",
    },
  ];
}

export function buildTodayView(input: {
  now: string;
  files: readonly FileCard[];
  items: readonly QueueItem[];
  overnight: readonly OvernightEvent[];
  actor: { name: string; role: Role };
}) {
  const { now, files, items, overnight, actor } = input;
  const byId = new Map(files.map((file) => [file.id, file]));
  const closesOn = (fileId: string) => byId.get(fileId)?.closesOn ?? "9999-12-31";
  const rows = buildQueueRows(
    rankQueue(items, closesOn),
    {
      address: (fileId) => byId.get(fileId)?.address ?? null,
      closesOn: (fileId) => byId.get(fileId)?.closesOn ?? null,
    },
    now,
  );
  const mineIds = new Set(items.filter((item) => isMine(item, actor.role)).map((item) => item.id));
  const count = mineIds.size;
  const dueToday = rows.filter((row) => mineIds.has(row.id) && row.dueUrgent).length;
  const first = actor.name.split(" ")[0] ?? actor.name;
  return {
    greeting: `${greeting(now)}, ${first}`,
    subtitle:
      count === 0
        ? "Nothing needs you right now. Everything is running on its own."
        : `${numberWord(count)} ${count === 1 ? "thing needs" : "things need"} you${dueToday > 0 ? `, ${numberWord(dueToday).toLowerCase()} due today` : ""}. Everything else is running on its own.`,
    stats: todayStats(files, now, items, actor.role),
    rows,
    counts: queueCounts(items),
    closings: upcomingClosings(files, now),
    overnight: overnight.map((event) => ({
      ...event,
      stamp: activityStamp(event.at, now).replace("Today ", ""),
    })),
    today: formatDayDate(now),
  };
}

export type TodayView = ReturnType<typeof buildTodayView>;
