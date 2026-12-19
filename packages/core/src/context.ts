import { type AuditLog, createAuditLog } from "./audit";
import type { Deps } from "./deps";
import type { User } from "./schemas";
import type { Store } from "./store";

/** What every service needs: the store, the audit log, and the injected clock and ids. */
export interface Context {
  store: Store;
  audit: AuditLog;
  deps: Deps;
  /**
   * The people who may act right now, by id, when the workspace knows it (a live office: the sign-in
   * directory). The store keeps people who were removed, because the audit trail names them, so an
   * office that sets this is saying that only these people count. Never saved with the workspace.
   * Left out, the store's users are the people (the demo, and tests).
   */
  presentPeople?: ReadonlyMap<string, PresentPerson>;
}

/**
 * Someone who is in the office now. `memberSince` is when they were last added (milliseconds), for
 * people who can be removed and added again; the same email gives the same id every time, so this
 * is what tells the person added today from the one removed last week.
 */
export type PresentPerson = User & { memberSince?: number };

export function createContext(store: Store, deps: Deps): Context {
  return { store, audit: createAuditLog(store, deps), deps };
}
