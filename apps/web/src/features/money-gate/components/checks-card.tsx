import { Card, CardHeader, Chip } from "@clearfile/ui";
import type { CheckRow } from "../gate-model";

/** The seven checks, each with what it found and, when it is not passing, what to do next. */
export function ChecksCard({ checks }: { checks: readonly CheckRow[] }) {
  const passed = checks.filter((c) => c.status === "pass").length;
  return (
    <Card as="section" aria-labelledby="checks" padding="none">
      <CardHeader
        id="checks"
        title="Before any money moves"
        meta={`${passed} of ${checks.length} passed`}
      />
      <ul className="m-0 list-none p-0">
        {checks.map((check) => (
          <li key={check.id} className="flex items-start gap-3 border-t border-line px-5 py-3">
            <Chip tone={check.tone} className="mt-0.5 min-w-[4.5rem] justify-center">
              {check.chip}
            </Chip>
            <div className="min-w-0">
              <p className="m-0 font-medium">{check.title}</p>
              <p className="m-0 text-xs text-muted md:text-[13px]">{check.detail}</p>
              {check.nextStep ? (
                <p className="m-0 mt-0.5 text-xs text-ink md:text-[13px]">
                  <span className="font-medium">Next:</span> {check.nextStep}
                </p>
              ) : null}
            </div>
          </li>
        ))}
      </ul>
    </Card>
  );
}
