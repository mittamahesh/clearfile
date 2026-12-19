export type DatabaseUrl = { ok: true; connectionString: string } | { ok: false; reason: string };

/**
 * The connection string from the server environment: `DATABASE_URL`, else `POSTGRES_URL` (the
 * name some Vercel integrations use). The string is a secret, so a refusal says what is wrong
 * with it in general terms and never repeats any of it.
 */
export function readDatabaseUrl(env: Readonly<Record<string, string | undefined>>): DatabaseUrl {
  const raw = [env.DATABASE_URL, env.POSTGRES_URL]
    .map((value) => value?.trim() ?? "")
    .find((value) => value !== "");
  if (raw === undefined) {
    return { ok: false, reason: "DATABASE_URL is not set (POSTGRES_URL is not set either)." };
  }
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return { ok: false, reason: "The database connection string is not a valid address." };
  }
  if (url.protocol !== "postgres:" && url.protocol !== "postgresql:") {
    return { ok: false, reason: "The database connection string must start with postgres://." };
  }
  if (url.hostname === "") {
    return { ok: false, reason: "The database connection string has no host." };
  }
  return { ok: true, connectionString: raw };
}
