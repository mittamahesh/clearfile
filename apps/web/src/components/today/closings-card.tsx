import { Card, Chip } from "@clearfile/ui";
import Link from "next/link";
import type { ClosingRow } from "../../lib/today-view";

export function ClosingsCard({ closings }: { closings: ClosingRow[] }) {
  return (
    <Card as="section" aria-labelledby="closings">
      <h2 id="closings" className="m-0 mb-3 text-base font-medium">
        Next closings
      </h2>
      {closings.length === 0 ? (
        <p className="m-0 text-sm text-muted">No closings coming up. New dates show here.</p>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-3 p-0">
          {closings.map((closing) => (
            <li key={closing.id} className="flex items-center gap-3">
              <div className="w-11 text-center" aria-hidden="true">
                <div className="text-[11px] text-muted">{closing.month}</div>
                <div className="text-lg leading-tight font-medium">{closing.day}</div>
              </div>
              <div className="min-w-0 flex-1">
                <Link
                  href={`/files/${closing.id}`}
                  className="rounded-sm font-medium hover:underline"
                >
                  {closing.address}
                  <span className="sr-only">
                    , closes {closing.month} {closing.day}
                  </span>
                </Link>
                <p className="m-0 text-xs text-muted">{closing.parties}</p>
              </div>
              <Chip tone={closing.tone}>{closing.label}</Chip>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
