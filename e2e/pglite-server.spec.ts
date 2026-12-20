import { createRequire } from "node:module";
import { PGlite } from "@electric-sql/pglite";
import { expect, test } from "@playwright/test";
import { freePort } from "./live-stack";
import { serialSocketServer } from "./pglite-server.ts";

// The throwaway Postgres of the e2e checks is one session shared by several connections (the app,
// a test helper, a test looking at the data). A big write sent as several pieces used to be broken
// into by another connection's plain query, which dropped the "unnamed" prepared statement it was
// part-way through: "unnamed prepared statement does not exist". See e2e/pglite-server.ts. No
// browser here; it only needs the database.

type Client = {
  connect(): Promise<void>;
  end(): Promise<void>;
  query(sql: string, params?: unknown[]): Promise<unknown>;
};

test("connections that write big values and ask plain questions do not break into each other", async () => {
  test.setTimeout(120_000);
  const { Client: Pg } = createRequire(new URL("../apps/web/package.json", import.meta.url))(
    "pg",
  ) as { Client: new (options: object) => Client };
  const db = await PGlite.create();
  const port = await freePort();
  const { server, queue } = serialSocketServer({ db, port, maxConnections: 4 });
  await server.start();
  await db.exec("create table kept (id int primary key, body jsonb)");
  const url = `postgres://postgres:postgres@127.0.0.1:${port}/postgres`;
  const clients: Client[] = [new Pg({ connectionString: url }), new Pg({ connectionString: url })];
  const asker: Client = new Pg({ connectionString: url });
  try {
    for (const client of [...clients, asker]) await client.connect();
    const failures: string[] = [];
    const attempt = async (run: () => Promise<unknown>) => {
      try {
        await run();
      } catch (error) {
        failures.push(error instanceof Error ? error.message : String(error));
      }
    };
    const big = JSON.stringify({ padding: "x".repeat(2_000_000) });
    const writer = async (client: Client, first: number) => {
      for (let i = 0; i < 15; i += 1) {
        await attempt(() =>
          client.query(
            "insert into kept (id, body) values ($1, $2::jsonb) on conflict (id) do update set body = $2::jsonb",
            [first + i, big],
          ),
        );
      }
    };
    const questions = async () => {
      for (let i = 0; i < 300; i += 1) {
        await attempt(() => asker.query("select 1"));
        await new Promise((done) => setTimeout(done, Math.random() * 5));
      }
    };
    const inProcess = async () => {
      for (let i = 0; i < 100; i += 1) {
        await attempt(() => queue.exclusive(() => db.query("select $1::int as n", [i])));
      }
    };
    await Promise.all([
      writer(clients[0] as Client, 0),
      writer(clients[1] as Client, 100),
      questions(),
      inProcess(),
    ]);
    expect(failures).toEqual([]);
    const rows = await queue.exclusive(() =>
      db.query<{ n: number }>("select count(*)::int as n from kept"),
    );
    expect(rows.rows[0]?.n).toBe(30);
  } finally {
    await Promise.all([...clients, asker].map((client) => client.end().catch(() => undefined)));
    await server.stop();
    await db.close();
  }
});
