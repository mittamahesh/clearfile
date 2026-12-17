import { type AuditLog, createAuditLog } from "./audit";
import type { Deps } from "./deps";
import type { Store } from "./store";

/** What every service needs: the store, the audit log, and the injected clock and ids. */
export interface Context {
  store: Store;
  audit: AuditLog;
  deps: Deps;
}

export function createContext(store: Store, deps: Deps): Context {
  return { store, audit: createAuditLog(store, deps), deps };
}
