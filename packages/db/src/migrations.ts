/**
 * The schema, as ordered statements that are each safe to run again. `ensureSchema()` runs them
 * on start. Database changes stay backward compatible (AGENTS.md): add, never rename or drop.
 */
export const MIGRATIONS: readonly string[] = [
  `create table if not exists workspace_snapshots (
  tenant_id  text primary key,
  version    bigint not null,
  data       jsonb not null,
  updated_at timestamptz not null default now()
)`,
];
