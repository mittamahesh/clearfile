import type { AuditEvent, Tenant } from "./schemas";
import type { AuditRepo, Repo, Store, TenantRepo } from "./store";
import { TenantMismatchError } from "./store";

/** Callers get copies, so changing a returned object never changes stored data. */
export class MemoryRepo<T extends { id: string; tenantId: string }> implements Repo<T> {
  private readonly byTenant = new Map<string, Map<string, T>>();

  get(tenantId: string, id: string): T | undefined {
    const item = this.byTenant.get(tenantId)?.get(id);
    return item === undefined ? undefined : structuredClone(item);
  }

  list(tenantId: string): T[] {
    return [...(this.byTenant.get(tenantId)?.values() ?? [])].map((item) => structuredClone(item));
  }

  put(tenantId: string, item: T): void {
    if (item.tenantId !== tenantId) throw new TenantMismatchError(tenantId, item.tenantId);
    const bucket = this.byTenant.get(tenantId) ?? new Map<string, T>();
    bucket.set(item.id, structuredClone(item));
    this.byTenant.set(tenantId, bucket);
  }

  delete(tenantId: string, id: string): boolean {
    return this.byTenant.get(tenantId)?.delete(id) ?? false;
  }
}

class MemoryTenants implements TenantRepo {
  private readonly tenants = new Map<string, Tenant>();

  get(tenantId: string): Tenant | undefined {
    const tenant = this.tenants.get(tenantId);
    return tenant === undefined ? undefined : structuredClone(tenant);
  }

  put(tenant: Tenant): void {
    this.tenants.set(tenant.id, structuredClone(tenant));
  }
}

class MemoryAudit implements AuditRepo {
  private readonly chains = new Map<string, AuditEvent[]>();

  list(tenantId: string): AuditEvent[] {
    return (this.chains.get(tenantId) ?? []).map((event) => structuredClone(event));
  }

  append(tenantId: string, event: AuditEvent): void {
    if (event.tenantId !== tenantId) throw new TenantMismatchError(tenantId, event.tenantId);
    const chain = this.chains.get(tenantId) ?? [];
    if (event.seq !== chain.length) {
      throw new Error(`Audit log is append-only: expected seq ${chain.length}, got ${event.seq}`);
    }
    chain.push(structuredClone(event));
    this.chains.set(tenantId, chain);
  }
}

/** The in-memory store used for the competition demo and tests. See decision 0003. */
export function createMemoryStore(): Store {
  return {
    tenants: new MemoryTenants(),
    users: new MemoryRepo(),
    files: new MemoryRepo(),
    documents: new MemoryRepo(),
    requirements: new MemoryRepo(),
    queueItems: new MemoryRepo(),
    drafts: new MemoryRepo(),
    approvals: new MemoryRepo(),
    audit: new MemoryAudit(),
  };
}
