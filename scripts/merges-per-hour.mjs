// Prints merged pull requests per hour for the last N hours (default 24).
// Usage: pnpm merges-per-hour [hours]
import { execFileSync } from "node:child_process";

const hours = Number(process.argv[2] ?? 24);
const since = new Date(Date.now() - hours * 3600_000).toISOString();
const out = execFileSync(
  "gh",
  [
    "pr",
    "list",
    "--state",
    "merged",
    "--search",
    `merged:>=${since}`,
    "--limit",
    "1000",
    "--json",
    "mergedAt",
  ],
  { encoding: "utf8" },
);
const merged = JSON.parse(out);
console.log(
  `${merged.length} merges in the last ${hours} hours = ${(merged.length / hours).toFixed(2)} per hour`,
);
