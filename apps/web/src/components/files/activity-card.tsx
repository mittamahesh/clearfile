import { Card, EmptyState } from "@clearfile/ui";
import type { ActivityRow } from "../../lib/file-view";

export function ActivityCard({ rows }: { rows: ActivityRow[] }) {
  return (
    <Card as="section" aria-labelledby="act">
      <h2 id="act" className="m-0 mb-3 text-base font-medium">
        Activity
      </h2>
      {rows.length === 0 ? (
        <EmptyState icon="clock" title="No activity yet">
          Everything that happens on this file is recorded here.
        </EmptyState>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-2.5 p-0 text-[13px]">
          {rows.map((row) => (
            <li key={row.id}>
              <span className="font-medium">{row.who ? `${row.when}, ${row.who}` : row.when}</span>{" "}
              <span className="text-muted">{row.text}</span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
