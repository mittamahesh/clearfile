# 0014: A live workspace saved as one snapshot per tenant in Postgres

Status: accepted

- **Problem:** the whole workspace lives in one server's memory (decision 0003). It starts from the demo seed after every restart, and on Vercel each function instance would hold its own copy. A real office needs a workspace that starts empty, survives restarts and is the same on every server instance.
- **Decision:** keep the synchronous `Store` and `Ledger` as they are. Save one tenant's whole state (store records, ledger, audit chain and the hash of its newest event) as one JSON document in `workspace_snapshots (tenant_id text primary key, version bigint, data jsonb, updated_at timestamptz)`. A request loads the snapshot, rebuilds a fresh store and ledger from it, runs the existing synchronous code, and saves with compare-and-swap (`update ... where tenant_id = $1 and version = $2`).
- **Why not an async store, or a table per record:** every service in `core` and `workflows` is synchronous and tested. An async `Store` touches all of it, and money code is in that path. A snapshot leaves it untouched, is simple to reason about, and is exact for one small office. The cost is in "What this does not do".
- **Where it lives:** `packages/db` has the `SnapshotRepository` (Postgres over a tiny `query(sql, params)` function, so `pg` and pglite both plug in; an in-memory copy for tests) and `createWorkspaceSession`, which does the load, version check, cache and save. `packages/workflows` has `exportWorkspace` and `importWorkspace`, and the empty live workspace.
- **One request, one copy.** Nothing is shared between requests except the last loaded snapshot, cached by version. One `select version` says whether the cache is current. A request that throws saves nothing. A request that changed nothing saves nothing.
- **Lost race:** if someone saved first, the save is refused and nothing of this request is written. The person sees "Someone else changed this file a moment ago. Reload and try again." Work is never silently overwritten and is never re-run on its own, because it may have had effects (an AI read, a draft). Only work that has no effect outside the workspace (the sign-in audit entries) may ask for a retry.
- **Exact:** the document has an envelope `{schema: 1, ...}`. An unknown schema, a record that does not match its contract, another tenant's record, or an audit chain that does not verify against the stored head hash is refused at load (fail closed, never repaired). The ledger is written with its key order kept, because jsonb reorders keys and the order of mail and fields matters. Dates are ISO strings, money is whole cents (a fractional `...Cents` value refuses to save), and a Date, Map, Set, class instance or non-finite number refuses to save instead of changing quietly. An `undefined` property is dropped and reads back as missing. A NUL character cannot be stored in jsonb and is refused with a plain message.
- **Copies, not references:** exports and imports copy, as the memory store does, so changing a live workspace never changes a snapshot or the cache.
- **Tenants:** every repository call names the tenant; one tenant never reads or saves another's row. The live workspace has one tenant, `office`.
- **Migrations:** `ensureSchema()` runs idempotent `create table if not exists` statements on start and is safe from several servers at once. Database changes stay backward compatible. A change to the document itself bumps `schema` and adds a reader for the old one.

## What this does not do

- **Whole-workspace conflicts.** Two people saving within the same moment, even on different files, conflict; the second retries by hand. Fine for a small office. If it hurts, split the snapshot per file.
- **Size.** Each save writes the whole document. It grows with the office's work and audit trail; a year of a small office is a few megabytes at most. Large uploaded PDFs must not be kept in it (they are read and dropped, decision 0008).
- **Outbox.** The demo `OutboxSender` is not saved. A live workspace sends through a real mail provider when it is set up, and keeps its own record of each message in the snapshot (decision 0016); with no mail settings nothing is sent.
- **No row-level security, no per-record audit table** (decision 0003 still lists both for later).
- **Backups** are Neon's point-in-time restore. See `docs/deploy-vercel.md`.

## How the web app uses it

- `WORKSPACE_MODE=live` selects it; unset is the demo, unchanged. A live workspace needs sign-in, a Postgres address (`DATABASE_URL`, or `POSTGRES_URL`) and starts empty. Anything missing answers 503 ("Live mode is on but the database is not set up."), never a fallback to memory (`proxy.ts`, `lib/live-mode.ts`).
- `lib/live-workspace.ts` holds one pool and one session per server process. `getWorkspace()` gives a page a fresh copy per request (never saved, so a read cannot write). Every action that writes goes through `withWorkspace` (`lib/with-workspace.ts`): run on a fresh copy, save with compare-and-swap, answer a lost race with the plain sentence. The sign-in audit entries use the same path and retry, because they have no effect outside the workspace.
- The signed-in person is the office's own record for their email (`livePersonId`), so the audit trail names them. Two people with the same role stay two people.
- The client status page creates its link user while rendering. In a live workspace that copy is never saved and the user is made again on the next view, so it is harmless.
- Money-gate actions go through `withWorkspace` like every other action, and act as the signed-in person (`actingAs`), not the first person with their role, because the gate counts people.
