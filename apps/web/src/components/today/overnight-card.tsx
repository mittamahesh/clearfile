import { Card, cx } from "@clearfile/ui";
import type { TodayView } from "../../lib/today-view";

const DOTS = { danger: "bg-dot-danger", info: "bg-dot-info", clear: "bg-dot-clear" } as const;

export function OvernightCard({ events }: { events: TodayView["overnight"] }) {
  return (
    <Card as="section" aria-labelledby="overnight">
      <h2 id="overnight" className="m-0 mb-1 text-base font-medium">
        Handled overnight
      </h2>
      <p className="m-0 mb-3 text-[13px] text-muted">
        What the assistant did while you were away. Nothing was sent without you.
      </p>
      <ul className="m-0 flex list-none flex-col gap-3 p-0 text-[13px]">
        {events.map((event) => (
          <li key={event.id} className="flex gap-2.5">
            <span
              aria-hidden="true"
              className={cx("mt-1.5 size-2 flex-none rounded-full", DOTS[event.tone])}
            />
            <div>
              <span className="font-medium">{event.what}</span> {event.where}
              <div className="text-xs text-muted">{event.stamp}</div>
            </div>
          </li>
        ))}
      </ul>
    </Card>
  );
}
