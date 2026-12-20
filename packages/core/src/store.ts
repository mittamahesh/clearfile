import type {
  Approval,
  AuditEvent,
  Document,
  DraftMessage,
  QueueItem,
  Requirement,
  Tenant,
  TitleFile,
  User,
} from "./schemas";

export class TenantMismatchError extends Error {
  constructor(expected: string, actual: string) {
    super(`Refusing to write: item belongs to tenant ${actual}, not ${expected}`);
    this.name = "TenantMismatchError";
  }
}

/**
 * Every read and write names the tenant. There is no call that works across tenants:
 * another tenant's data is never returned, listed or changed.
 */
export interface Repo<T extends { id: string; tenantId: string }> {
  get(tenantId: string, id: string): T | undefined;
  list(tenantId: string): T[];
  /** Inserts or replaces. Throws TenantMismatchError if `item.tenantId` is not `tenantId`. */
  put(tenantId: string, item: T): void;
  /** Removes one item of this tenant. True when it was there. Nothing of another tenant is touched. */
  delete(tenantId: string, id: string): boolean;
}

/** Append-only. One hash chain per tenant. */
export interface AuditRepo {
  list(tenantId: string): AuditEvent[];
  /** Throws if the event is for another tenant or `seq` is not the next position. */
  append(tenantId: string, event: AuditEvent): void;
}

export interface TenantRepo {
  /** A tenant can only be read by its own id. */
  get(tenantId: string): Tenant | undefined;
  put(tenant: Tenant): void;
}

export interface Store {
  tenants: TenantRepo;
  users: Repo<User>;
  files: Repo<TitleFile>;
  documents: Repo<Document>;
  requirements: Repo<Requirement>;
  queueItems: Repo<QueueItem>;
  drafts: Repo<DraftMessage>;
  approvals: Repo<Approval>;
  audit: AuditRepo;
}
