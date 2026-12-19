import { createHash } from "node:crypto";
import {
  createContext,
  createMemoryStore,
  type Deps,
  type Role,
  systemDeps,
} from "@clearfile/core";
import { exportWorkspace, importWorkspace, type WorkspaceSnapshot } from "./snapshot";
import { createLedger, type WorkflowContext } from "./state";

/** The one tenant of a live workspace. A snapshot is saved under this id. */
export const LIVE_TENANT_ID = "office";

/** A person who can sign in, as the sign-in list describes them. */
export interface LivePerson {
  email: string;
  name: string;
  role: Role;
}

/** The same person always gets the same id, so the audit trail keeps pointing at them. */
export function livePersonId(email: string): string {
  const digest = createHash("sha256").update(email.trim().toLowerCase()).digest("hex");
  return `user-${digest.slice(0, 16)}`;
}

/**
 * Makes the office's name and its people match the sign-in list. People are added or renamed in
 * place and never removed, because the audit trail still names them. Client link users and
 * everything else in the workspace are left alone.
 */
export function syncPeople(
  ctx: WorkflowContext,
  officeName: string,
  people: readonly LivePerson[],
): void {
  ctx.store.tenants.put({ id: ctx.tenantId, name: officeName });
  for (const person of people) {
    ctx.store.users.put(ctx.tenantId, {
      id: livePersonId(person.email),
      tenantId: ctx.tenantId,
      name: person.name,
      role: person.role,
    });
  }
}

/**
 * An empty workspace for a real office: no files, documents, mail or requirements. It holds only
 * the tenant and its people. Nothing from the demo seed is in it.
 */
export function createLiveWorkspace(options: {
  officeName: string;
  people: readonly LivePerson[];
  deps?: Deps;
}): WorkflowContext {
  const store = createMemoryStore();
  const ctx: WorkflowContext = {
    ...createContext(store, options.deps ?? systemDeps),
    tenantId: LIVE_TENANT_ID,
    ledger: createLedger(),
  };
  syncPeople(ctx, options.officeName, options.people);
  return ctx;
}

/**
 * How the live workspace is made, saved and made again, in the shape the persistence session
 * wants. Opening a saved workspace also brings the office name and the people up to date with the
 * sign-in list, so a new person can sign in and be a real user without a migration.
 */
export function liveCodec(options: {
  officeName: string;
  people: readonly LivePerson[];
  deps?: Deps;
}) {
  return {
    create: (): WorkflowContext => createLiveWorkspace(options),
    restore: (data: unknown): WorkflowContext => {
      const ctx = importWorkspace(data, options.deps);
      syncPeople(ctx, options.officeName, options.people);
      return ctx;
    },
    capture: (ctx: WorkflowContext): WorkspaceSnapshot => exportWorkspace(ctx),
  };
}
