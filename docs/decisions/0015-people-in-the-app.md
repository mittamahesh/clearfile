# 0015: People added and removed inside the app, saved in Postgres

Status: accepted

- **Problem:** the people who may sign in come only from `CLEARFILE_USERS` (ADR 0011). The value is a
  secret the owner cannot read back, so adding a colleague means rebuilding the whole list by hand
  and redeploying. A real title office needs a manager to add and remove people from inside the app.
- **Scope:** live mode only (`WORKSPACE_MODE=live`, ADR 0014). The demo is unchanged: it has no
  database and no People section.

## Decisions

- **`CLEARFILE_USERS` stays the bootstrap list.** At least one manager must come from it. Nobody in
  the database can be added by anyone else until a manager exists, so this is also what keeps the
  office from being locked out. People in it are "set up by admin": the app cannot change, remove or
  re-password them. Their changes stay a redeploy.
- **Everyone else is in `app_users`**, created on first use by the same idempotent migration list as
  `workspace_snapshots` (`packages/db`): `email` (primary key, lower case, checked by the database),
  `name`, `role` (`processor`, `closer`, `manager`, checked by the database; the client role cannot
  sign in), `hash`, `created_by`, `created_at` and `valid_from` (whole milliseconds). Adding a table
  is backward compatible.
- **Same passwords as before.** `hash` is the scrypt string from `lib/auth/password.ts`
  (`hashPassword`, checked with `verifyPassword`, same cost floor, same 12 character minimum). No
  plain password is ever stored, logged or put in the audit trail.
- **The environment wins on an email clash.** Sign-in and session checks look in the environment
  first. The app refuses to add an email that the environment has, and a row that clashes anyway is
  ignored (the People list shows the administrator's entry once).
- **One lookup, three callers** (`lib/auth/directory.ts`, `live-directory.ts`). Sign-in, the proxy and
  `currentSession()` all resolve a person through the same function, so they cannot disagree.
  - **Sign-in** asks the database even for an email that is in the environment (the environment
    still wins), so a person from the environment and anyone else take the same steps and about the
    same time. An email that is nowhere runs the same dummy scrypt check as before. The throttle is
    checked before any lookup or password work, exactly as before, and the "one answer for every
    failure" sentence is unchanged.
  - **Every request** in a live workspace re-reads the person: the proxy (first lock, now async) and
    `requireSession`/`currentSession` (second lock, every server action and screen). A person
    removed in the app is "no such person" on their next request; a changed role applies at once,
    because role and name come from the current record, never from the cookie. A person in the
    environment costs no database call on a request. If the database cannot be reached for a person
    added in the app, the answer is "not signed in" (fail closed).
  - **`valid_from`** makes a person's older cookies void: it is set when they are added and when they
    change their password. So a person removed and added again does not get an old cookie back, and a
    password change signs out every other device. The browser that changed it is given a new cookie in
    the same action. A sign-in never starts earlier than `valid_from`, so a faster server clock cannot
    lock someone out. The proxy does not extend a session on a server action, so an older cookie sent
    with the action cannot overwrite the new one.
- **Settings > People (managers only).** Name, email, role, and "Set up by admin" or "Added in app".
  Add, change role and remove (two steps) for people added in the app. Every action checks the role
  on the server, from the current list (a stale or forged cookie that says manager is refused), in
  `lib/people/service.ts`; the UI hiding the section is only a convenience.
  - **Add.** The server makes a temporary password (16 symbols from a 31 symbol alphabet with no
    look-alikes, about 79 bits, from `crypto.randomInt`), hashes it, and returns it once in the
    action's answer. The screen shows it with a Copy button and drops it on Done or on any reload. It
    is not kept, not logged and not written to the audit trail. The person is asked to change it.
  - **Refusals.** You cannot remove yourself or change your own role. The environment's people cannot
    be changed here. The last manager cannot be removed or demoted: the check and the change are one
    SQL statement that locks the manager rows (`for update`), and it counts the environment's
    managers, so two managers removing each other at once cannot both succeed.
  - **Own password.** Any signed-in person added in the app can change their own password with the
    current one (at least 12 characters, different from the old one, typed twice). Wrong tries count
    against the same per-email limit as signing in. A person set up by the administrator is told their
    password is set by the administrator, because the environment's hash wins and a change here would
    do nothing.
- **Audit.** Every add, removal, role change and own-password change is written to the workspace
  ledger as `people.added`, `people.removed`, `people.role-changed` and `people.password-changed`,
  with plain sentences such as "Ada Example (ada@example.test) was added as closer, added by Max
  Example". The entry is saved with the rest of the office (compare-and-swap, retried on a lost race,
  as the sign-in entries are). A new person (or a changed role) is also written into the office's own
  list of people so the trail names them; a removed person stays in that list, because the trail still
  names them. If the entry cannot be written after an add, the person is taken out again; after a
  removal or role change the change stands (ending someone's access matters most) and the manager is
  told the trail was not written. The People section shows the last five changes.
- **Weight of the proxy.** The database pool lives in `lib/live-db.ts`, which imports no workflows or
  AI code, so the proxy stays light. The pool is shared with the saved office.

## What this does not do

- **No invitation email, no reset link.** A manager gives the person the temporary password. A
  forgotten password for someone added in the app is a manager removing and adding them again (a new
  temporary password, and their old sessions end). A forgotten password for someone from the
  environment is still a redeploy.
- **No forced change on first sign-in.** The screen asks; it does not insist.
- **No per-session sign-out.** A stolen cookie works until it expires, the person is removed, or
  their password is changed (which now ends every older session of theirs). The change of
  `SESSION_SECRET` still signs everyone out.
- **The environment's people cannot change their password here**, and cannot be removed or demoted
  here.
- **Removed people stay in the office's list of people** (so the trail names them). They cannot sign
  in. Where the app picks "the first closer" (a few money screens act as the signed-in person's own
  role, so they are not affected), a removed closer could still be the one picked for someone else's
  role. This is the same as a person taken out of `CLEARFILE_USERS` today.
- **Whole-office saves still conflict.** A person added at the same moment as other work is retried
  on the sign-in/people path only; other actions keep ADR 0014's "someone else changed this" answer.
- **Not verified here:** behaviour on Vercel with Neon, against a real network round trip (the proxy
  makes one extra query per request for a person added in the app); everything else ran on a real
  Postgres engine (pglite), with a socket for the end-to-end run.
