import { Card, CardHeader, Chip, cx } from "@clearfile/ui";
import type { ClockDay, ClockModel } from "../../../../../../lib/settlement-clock";

const KIND_STYLE: Record<ClockDay["kind"], string> = {
  received: "border-line-control bg-waiting-bg text-waiting-fg",
  counted: "border-indigo-600 bg-indigo-50 text-indigo-800",
  skipped: "border-dashed border-line-control bg-transparent text-muted",
  after: "border-line bg-surface text-ink",
};

function DayCell({ day }: { day: ClockDay }) {
  return (
    <li
      className={cx(
        "flex min-h-[5.5rem] w-[4.75rem] flex-none flex-col items-center gap-0.5 rounded-control border px-1.5 py-2 text-center",
        KIND_STYLE[day.kind],
        day.isClosing && "ring-2 ring-indigo-600 ring-offset-2",
      )}
    >
      <span className="text-xs">{day.weekday}</span>
      <span className={cx("text-[13px] font-medium", day.kind === "skipped" && "line-through")}>
        {day.dayLabel}
      </span>
      <span className="text-[11px] leading-tight">{day.caption}</span>
      {day.isClosing ? (
        <span className="text-[11px] leading-tight font-medium">Planned closing</span>
      ) : null}
    </li>
  );
}

function Row({ label, value }: { label: string; value: string | null }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="text-muted">{label}</dt>
      <dd className="m-0 text-right font-medium">{value ?? "Not yet"}</dd>
    </div>
  );
}

/** Three business days, drawn as days: Sundays and holidays are shown but not counted. */
export function ClockCard({ clock }: { clock: ClockModel }) {
  return (
    <Card
      as="section"
      id="clock"
      aria-labelledby="clock-title"
      padding="none"
      className="scroll-mt-6"
    >
      <CardHeader
        id="clock-title"
        title="Three-day clock"
        actions={<Chip tone={clock.tone}>{clock.chip}</Chip>}
      />
      <div className="px-5 pb-5">
        <dl className="m-0 flex flex-col gap-2 text-sm">
          <Row label="Closing Disclosure received" value={clock.received} />
          <Row label="Earliest closing date" value={clock.earliest} />
          <Row label="Planned closing date" value={clock.closing} />
        </dl>
        <p className="m-0 mt-3 text-[13px]">{clock.summary}</p>
        {clock.days.length > 0 ? (
          <ol
            aria-label="Days from the Closing Disclosure to closing"
            className="m-0 mt-4 flex list-none flex-wrap gap-2 p-0"
          >
            {clock.days.map((day) => (
              <DayCell key={day.iso} day={day} />
            ))}
          </ol>
        ) : null}
        <p className="m-0 mt-4 text-xs text-muted">{clock.note}</p>
      </div>
    </Card>
  );
}
