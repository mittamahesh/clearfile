import { PGlite } from "@electric-sql/pglite";
import { serialSocketServer } from "./pglite-server.ts";

/**
 * A throwaway Postgres for the live-workspace e2e copy of the app: pglite (a real Postgres engine
 * compiled to WebAssembly) behind a local socket, so the app's own `pg` driver talks to it. It
 * holds everything in memory, listens on 127.0.0.1 only, and holds nothing real.
 */
/** The same port as E2E_DATABASE_PORT in people-fixtures.ts. */
const port = 54329;
const db = await PGlite.create();
// Several connections share the one session (the app, and the seed helpers of the money checks), so
// they are served one whole query at a time: see e2e/pglite-server.ts.
const { server } = serialSocketServer({ db, port, maxConnections: 4 });
await server.start();
process.stderr.write(`test database listening on 127.0.0.1:${port}\n`);

const stop = async () => {
  await server.stop();
  await db.close();
  process.exit(0);
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
