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
  // People added inside the app (docs/decisions/0015-people-in-the-app.md). The password is only
  // ever the scrypt hash. Times are whole milliseconds, as the sign-in code counts them.
  `create table if not exists app_users (
  email      text primary key check (email = lower(email) and length(email) <= 254),
  name       text not null check (length(name) between 1 and 100),
  role       text not null check (role in ('processor', 'closer', 'manager')),
  hash       text not null,
  created_by text not null,
  created_at bigint not null,
  valid_from bigint not null
)`,
];
