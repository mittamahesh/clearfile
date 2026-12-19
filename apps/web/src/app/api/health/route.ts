// The host's health check calls this (docs/deploy.md). It says that the server is up and, in a
// live workspace, whether the database answers: no version, no environment, no connection string
// and no driver error text, and no sign-in, so it stays public.

import { isLiveMode } from "../../../lib/live-mode";
import { databaseStatus } from "../../../lib/live-workspace";

export const dynamic = "force-dynamic";

export async function GET(): Promise<Response> {
  return Response.json(
    {
      status: "ok",
      mode: isLiveMode() ? "live" : "demo",
      database: await databaseStatus(),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
