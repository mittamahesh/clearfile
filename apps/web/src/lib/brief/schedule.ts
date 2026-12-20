import type { Schedule, ScheduleItem } from "./types";

const REQUIREMENTS = /schedule\s+b\b.*\brequirements?\b/i;
const EXCEPTIONS = /schedule\s+b\b.*\bexceptions?\b/i;
const OTHER_SCHEDULE = /^\s*schedule\s+[a-z]\b/i;
const NUMBERED = /^\s*\d+[.)]\s+(\S.*)$/;

/**
 * The numbered lines under "Schedule B, Part I: Requirements" and "Part II: Exceptions" in a
 * commitment's own text. Null when either heading is missing: a Schedule B that cannot be found is
 * unknown, never "nothing listed". A line is quoted exactly as printed, with its page.
 */
export function readSchedule(
  documentId: string,
  pages: readonly (readonly string[])[],
): Schedule | null {
  const requirements: ScheduleItem[] = [];
  const exceptions: ScheduleItem[] = [];
  let section: ScheduleItem[] | null = null;
  let sawRequirements = false;
  let sawExceptions = false;
  pages.forEach((lines, index) => {
    for (const line of lines) {
      if (REQUIREMENTS.test(line)) {
        section = requirements;
        sawRequirements = true;
      } else if (EXCEPTIONS.test(line)) {
        section = exceptions;
        sawExceptions = true;
      } else if (OTHER_SCHEDULE.test(line)) {
        section = null;
      } else if (section !== null && NUMBERED.test(line)) {
        section.push({ text: line.trim(), page: index + 1 });
      }
    }
  });
  return sawRequirements && sawExceptions ? { documentId, requirements, exceptions } : null;
}
