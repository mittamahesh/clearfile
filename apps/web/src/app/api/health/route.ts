// The host's health check calls this (docs/deploy.md). It says only that the server is up: no
// version, no environment, no store access, and no sign-in, so it stays public.

export const dynamic = "force-dynamic";

export function GET(): Response {
  return Response.json({ status: "ok" }, { headers: { "Cache-Control": "no-store" } });
}
