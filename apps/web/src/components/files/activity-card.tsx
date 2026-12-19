import { Card } from "@clearfile/ui";
import type { ActivityRow } from "../../lib/file-view";
import { VerifyChain } from "./verify-chain";

export function ActivityCard({ rows }: { rows: ActivityRow[] }) {
  return (
    <Card as="section" aria-labelledby="act">
      <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-2">
        <h2 id="act" className="m-0 text-base font-medium">
          Activity
        </h2>
        <span className="text-[13px] text-muted">
          Every step is on the audit trail, with who did it.
        </span>
      </div>
      {rows.length === 0 ? (
        <p className="m-0 text-sm text-muted">
          Nothing has happened on this file yet. Everything that does is recorded here.
        </p>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-2.5 p-0 text-[13px]">
          {rows.map((row) => (
            <li key={row.id} className="break-words">
              <span className="font-medium">{row.who ? `${row.when}, ${row.who}` : row.when}</span>{" "}
              <span className="text-muted">{row.text}</span>
            </li>
          ))}
        </ul>
      )}
      <VerifyChain />
    </Card>
  );
}
