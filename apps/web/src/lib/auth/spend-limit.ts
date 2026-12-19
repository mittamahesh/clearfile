/**
 * A cap on how many uploads may reach the paid AI service each day, so a stuck script or a stolen
 * session cannot run up a bill. Counted in memory per UTC day: a restart starts the count again.
 */

export const DEFAULT_PER_USER_PER_DAY = 20;
export const DEFAULT_PER_DAY = 100;

export const DAILY_LIMIT_MESSAGE =
  "The daily limit for AI reading has been reached. Try again tomorrow or ask an administrator.";

type Env = Readonly<Record<string, string | undefined>>;

/** A whole number of zero or more. Anything else (empty, text, negative, 2.5) means the default. */
function limitFrom(raw: string | undefined, fallback: number): number {
  const value = raw?.trim() ?? "";
  return /^\d{1,9}$/.test(value) ? Number(value) : fallback;
}

export type SpendLimits = { perUser: number; perDay: number };

export const spendLimitsFrom = (env: Env): SpendLimits => ({
  perUser: limitFrom(env.AI_UPLOADS_PER_USER_PER_DAY, DEFAULT_PER_USER_PER_DAY),
  perDay: limitFrom(env.AI_UPLOADS_PER_DAY, DEFAULT_PER_DAY),
});

/** The day a time falls on, in UTC, as `2026-12-19`. */
export const utcDay = (now: number): string => new Date(now).toISOString().slice(0, 10);

export type SpendLedger = {
  /**
   * Counts one attempt that is about to reach the model and says whether it may go ahead. Over a
   * limit nothing is counted. `person` is who is signed in, or null when nobody signs in (the
   * local demo), where only the daily total applies.
   */
  reserve(person: string | null, now: number, limits: SpendLimits): boolean;
};

export function createSpendLedger(): SpendLedger {
  let day = "";
  let total = 0;
  const people = new Map<string, number>();
  return {
    reserve(person, now, limits) {
      const today = utcDay(now);
      if (today !== day) {
        day = today;
        total = 0;
        people.clear();
      }
      const mine = person === null ? 0 : (people.get(person) ?? 0);
      if (total >= limits.perDay || (person !== null && mine >= limits.perUser)) return false;
      total += 1;
      if (person !== null) people.set(person, mine + 1);
      return true;
    },
  };
}

const LEDGER = Symbol.for("clearfile.spend-ledger");
type Holder = { [LEDGER]?: SpendLedger };

/** The one ledger the server shares. Reads the limits from the environment each time. */
export function reserveAiUpload(person: string | null, now: number, env: Env): boolean {
  const holder = globalThis as Holder;
  holder[LEDGER] ??= createSpendLedger();
  return holder[LEDGER].reserve(person, now, spendLimitsFrom(env));
}

/** For tests: start the day's count again. */
export function resetSpendLedger(): void {
  delete (globalThis as Holder)[LEDGER];
}
