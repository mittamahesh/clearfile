import type { QueryFn } from "./postgres-repository";

/** The roles a person added in the app can have. The client role can never sign in. */
export const STORED_ROLES = ["processor", "closer", "manager"] as const;
export type StoredRole = (typeof STORED_ROLES)[number];

/** One person added in the app. `hash` is the scrypt string and nothing else: never a password. */
export interface StoredUser {
  /** Lower case. Unique. */
  email: string;
  name: string;
  role: StoredRole;
  hash: string;
  /** The email of the manager who added them. */
  createdBy: string;
  /** When they were added, in milliseconds since 1970. */
  createdAt: number;
  /**
   * A session signed in before this moment is not accepted. It is set when the person is added and
   * when they change their password, so a person who was removed and added again, or who changed
   * their password, does not get an old cookie back.
   */
  validFrom: number;
}

export type NewStoredUser = Omit<StoredUser, "validFrom">;

export type AddUserOutcome = "added" | "exists";
export type RemoveUserOutcome = "removed" | "not-found" | "last-manager";
export type ChangeRoleOutcome = "changed" | "not-found" | "last-manager";

/**
 * People added in the app, in the `app_users` table. Every method names the person by email and
 * lower-cases it, so a repeated address in another case is the same person.
 */
export interface UserRepository {
  list(): Promise<StoredUser[]>;
  find(email: string): Promise<StoredUser | null>;
  /** Adds a person. An email that is already here is refused ("exists"), never overwritten. */
  add(user: NewStoredUser): Promise<AddUserOutcome>;
  /**
   * Removes a person, unless they are a manager and no other manager would be left.
   * `managersElsewhere` is how many managers exist outside this table (the ones in the environment,
   * which cannot be removed here): the last-manager check counts them. The check and the delete are
   * one statement that locks the managers, so two managers removing each other cannot both succeed.
   */
  remove(email: string, managersElsewhere: number): Promise<RemoveUserOutcome>;
  /** Changes a role, with the same last-manager check when a manager would stop being one. */
  setRole(email: string, role: StoredRole, managersElsewhere: number): Promise<ChangeRoleOutcome>;
  /** Replaces the hash and moves `validFrom`, so every older session stops working. */
  setPassword(email: string, hash: string, validFrom: number): Promise<boolean>;
}

const lower = (email: string): string => email.trim().toLowerCase();

function toStoredUser(row: Record<string, unknown>): StoredUser {
  return {
    email: String(row.email),
    name: String(row.name),
    role: String(row.role) as StoredRole,
    hash: String(row.hash),
    createdBy: String(row.created_by),
    createdAt: Number(row.created_at),
    validFrom: Number(row.valid_from),
  };
}

const COLUMNS = "email, name, role, hash, created_by, created_at, valid_from";

/** Both guards lock every manager row first, so a concurrent removal waits and then sees the result. */
const LOCK_MANAGERS = "managers as (select email from app_users where role = 'manager' for update)";

export function createPostgresUserRepository(query: QueryFn): UserRepository {
  return {
    async list() {
      const { rows } = await query(`select ${COLUMNS} from app_users order by created_at, email`);
      return rows.map(toStoredUser);
    },
    async find(email) {
      const { rows } = await query(`select ${COLUMNS} from app_users where email = $1`, [
        lower(email),
      ]);
      const row = rows[0];
      return row === undefined ? null : toStoredUser(row);
    },
    async add(user) {
      const { rows } = await query(
        `insert into app_users (email, name, role, hash, created_by, created_at, valid_from)
         values ($1, $2, $3, $4, $5, $6, $6)
         on conflict (email) do nothing
         returning email`,
        [lower(user.email), user.name, user.role, user.hash, lower(user.createdBy), user.createdAt],
      );
      return rows[0] === undefined ? "exists" : "added";
    },
    async remove(email, managersElsewhere) {
      const { rows } = await query(
        `with ${LOCK_MANAGERS},
              target as (select role from app_users where email = $1),
              gone as (
                delete from app_users
                 where email = $1
                   and (role <> 'manager'
                        or $2::int + (select count(*) from managers where email <> $1) >= 1)
                returning email
              )
         select (select count(*) from target)::int as found, (select count(*) from gone)::int as done`,
        [lower(email), managersElsewhere],
      );
      const row = rows[0] ?? {};
      if (Number(row.done) === 1) return "removed";
      return Number(row.found) === 0 ? "not-found" : "last-manager";
    },
    async setRole(email, role, managersElsewhere) {
      const { rows } = await query(
        `with ${LOCK_MANAGERS},
              target as (select role from app_users where email = $1),
              changed as (
                update app_users set role = $2
                 where email = $1
                   and (role <> 'manager' or $2 = 'manager'
                        or $3::int + (select count(*) from managers where email <> $1) >= 1)
                returning email
              )
         select (select count(*) from target)::int as found, (select count(*) from changed)::int as done`,
        [lower(email), role, managersElsewhere],
      );
      const row = rows[0] ?? {};
      if (Number(row.done) === 1) return "changed";
      return Number(row.found) === 0 ? "not-found" : "last-manager";
    },
    async setPassword(email, hash, validFrom) {
      const { rows } = await query(
        "update app_users set hash = $2, valid_from = $3 where email = $1 returning email",
        [lower(email), hash, validFrom],
      );
      return rows[0] !== undefined;
    },
  };
}
