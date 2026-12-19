// The live smoke test is a manual check of a real, deployed site. It never runs in CI. This file
// decides whether a run may start: the three settings it needs come only from the environment, and
// a message that explains what is missing never contains a value.

export type SmokeSettings = { baseUrl: string; email: string; password: string };

export type SmokeGuard = { ok: true; settings: SmokeSettings } | { ok: false; message: string };

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

const MISSING_URL = [
  "SMOKE_BASE_URL is not set, so the live smoke test did not run.",
  "It checks a real deployed site by hand and never runs in CI.",
  "Run apps/web/scripts/smoke.sh in your own Terminal: it asks for the address, email and password.",
].join("\n");

/** Reads the three settings from an environment. Nothing here prints or returns a secret. */
export function readSmokeSettings(env: Record<string, string | undefined>): SmokeGuard {
  const rawUrl = (env.SMOKE_BASE_URL ?? "").trim();
  if (rawUrl === "") return { ok: false, message: MISSING_URL };

  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return {
      ok: false,
      message: "SMOKE_BASE_URL is not a web address (for example https://example.vercel.app).",
    };
  }
  const local = LOCAL_HOSTS.has(url.hostname);
  if (url.protocol !== "https:" && !(url.protocol === "http:" && local)) {
    return {
      ok: false,
      message: "SMOKE_BASE_URL must start with https:// (http:// is only allowed for localhost).",
    };
  }

  const email = (env.SMOKE_EMAIL ?? "").trim();
  const password = env.SMOKE_PASSWORD ?? "";
  const missing = [email === "" ? "SMOKE_EMAIL" : null, password === "" ? "SMOKE_PASSWORD" : null]
    .filter((name) => name !== null)
    .join(" and ");
  if (missing !== "") {
    return {
      ok: false,
      message: `${missing} not set. Run apps/web/scripts/smoke.sh to be asked for it.`,
    };
  }
  return { ok: true, settings: { baseUrl: url.origin, email, password } };
}
