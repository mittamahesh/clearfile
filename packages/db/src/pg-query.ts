import pg from "pg";
import type { QueryFn } from "./postgres-repository";

export interface PgConnection {
  query: QueryFn;
  close(): Promise<void>;
}

/**
 * A small pool for a serverless function: at most 2 connections, dropped soon after use so an idle
 * function holds nothing open. SSL comes from the connection string itself (`sslmode=require`,
 * as Neon gives it). Nothing connects until the first query.
 */
export function connectPg(connectionString: string): PgConnection {
  const pool = new pg.Pool({
    connectionString,
    max: 2,
    connectionTimeoutMillis: 5_000,
    idleTimeoutMillis: 10_000,
    allowExitOnIdle: true,
  });
  // An idle client that loses its connection must not crash the server.
  pool.on("error", () => {});
  return {
    query: async (sql, params) => {
      const result = await pool.query(sql, params === undefined ? undefined : [...params]);
      return { rows: result.rows as Record<string, unknown>[] };
    },
    close: () => pool.end(),
  };
}
