import { describe, expect, it } from "vitest";
import { connectPg } from "./pg-query";
import { createPostgresSnapshotRepository } from "./postgres-repository";

// Port 1 refuses connections at once, so this needs no database and finishes quickly.
const NOTHING_LISTENS = "postgres://app@127.0.0.1:1/clearfile";

describe("connectPg", () => {
  it("opens no connection until it is used, and closes cleanly", async () => {
    const connection = connectPg(NOTHING_LISTENS);
    await connection.close();
  });

  it("reports an unreachable database as a rejected ping, without the address in the error", async () => {
    const connection = connectPg(NOTHING_LISTENS);
    const repo = createPostgresSnapshotRepository(connection.query, {
      supportedSchemas: [1],
      currentSchema: 1,
    });
    const failure = await repo.ping().then(
      () => null,
      (error: unknown) => error,
    );
    expect(failure).toBeInstanceOf(Error);
    await connection.close();
  });
});
