# 0003: Persistence behind an interface, in memory for the demo

Status: accepted

- **Decision:** `packages/core` defines a `Store` interface (one repository per kind of record, plus an append-only audit repository). The competition demo uses the in-memory implementation, `createMemoryStore()`. A Postgres implementation replaces it later, in `packages/db`, without changing any service in `core`.
- **Tenant isolation lives in the interface.** Every read and write names a `tenantId`. There is no call that lists or fetches across tenants. A write whose item belongs to a different tenant is refused. Tests prove that tenant A can never read, list or change tenant B's data, even with the same record id.
- **Copies, not references.** The in-memory store returns copies, so a caller cannot change stored data without a write, and the audit chain cannot be edited by mutating a returned event.
- **Audit log:** one hash chain per tenant (sha256 over every field and the previous hash). `verifyChain` detects any edit, deletion, insertion or reorder. Events cut off the end are only visible if the newest hash is kept elsewhere (`expectedHead`); the Postgres version should store it separately or sign it.
- **Why:** a demo needs no database to run, tests stay fast and deterministic, and the interface keeps the later swap small. The cost is that nothing survives a restart; that is acceptable for the demo and not for production.
- **Postgres later:** add row-level security keyed on `tenant_id` as a second wall behind the interface, make the audit table insert-only, and keep database changes backward compatible.
