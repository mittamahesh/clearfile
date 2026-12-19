// The host's health check calls this (docs/deploy.md). It says that the server is up and, in a
// live workspace, whether the database answers: no version, no environment, no connection string
// and no driver error text, and no sign-in, so it stays public.
//
// Plain `GET /api/health` is for liveness and always answers 200 while the server runs, so a host
// does not restart a server just because the database is down. `GET /api/health?deep=1` is for
// uptime monitors: it answers 503 when a live office's database cannot be used.

import { isLiveMode } from "../../../lib/live-mode";
import { databaseStatus } from "../../../lib/live-workspace";

export const dynamic = "force-dynamic";

const isDeep = (request: Request): boolean =>
  ["1", "true"].includes(new URL(request.url).searchParams.get("deep") ?? "");

export async function GET(
  request: Request = new Request("http://localhost/api/health"),
): Promise<Response> {
  const live = isLiveMode();
  const database = await databaseStatus();
  const down = isDeep(request) && live && database !== "ok";
  return Response.json(
    { status: down ? "unavailable" : "ok", mode: live ? "live" : "demo", database },
    { status: down ? 503 : 200, headers: { "Cache-Control": "no-store" } },
  );
}
