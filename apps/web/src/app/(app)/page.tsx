import { Card, EmptyState, ErrorState, SkeletonRows, Stat, StatGroup } from "@clearfile/ui";
import type { Metadata } from "next";
import { LinkButton } from "../../components/link-button";
import { PageHeader } from "../../components/page-header";
import { ClosingsCard } from "../../components/today/closings-card";
import { OvernightCard } from "../../components/today/overnight-card";
import { QueueList } from "../../components/today/queue-list";
import { parseDemoState } from "../../lib/demo-state";
import { buildTodayView } from "../../lib/today-view";

export const metadata: Metadata = { title: "Today" };

export default async function TodayPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const state = parseDemoState((await searchParams).state);
  const view = buildTodayView();

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={view.greeting}
        subtitle={state === "ready" ? view.subtitle : "Here is where things stand."}
      />
      <StatGroup aria-label="Where things stand">
        {view.stats.map((stat) => (
          <Stat key={stat.label} label={stat.label} value={stat.value} hint={stat.hint} />
        ))}
      </StatGroup>
      <div className="flex flex-col items-start gap-6 xl:flex-row">
        <div className="w-full min-w-0 xl:flex-[999_1_520px]">
          {state === "ready" ? (
            <QueueList rows={view.rows} counts={view.counts} />
          ) : (
            <Card as="section" aria-labelledby="needs-state" padding="none">
              <h2 id="needs-state" className="m-0 px-5 pt-4 text-base font-medium">
                Needs you
              </h2>
              {state === "loading" ? <SkeletonRows label="Loading what needs you" /> : null}
              {state === "empty" ? (
                <EmptyState title="You are all caught up">
                  Nothing needs you right now. The assistant will tell you when that changes.
                </EmptyState>
              ) : null}
              {state === "error" ? (
                <ErrorState
                  title="We could not load your list"
                  action={<LinkButton href="/">Try again</LinkButton>}
                >
                  Your files are safe. Check your connection and try again.
                </ErrorState>
              ) : null}
            </Card>
          )}
        </div>
        <div className="flex w-full min-w-0 flex-col gap-6 xl:flex-[1_1_320px]">
          <ClosingsCard closings={view.closings} />
          <OvernightCard events={view.overnight} />
        </div>
      </div>
    </div>
  );
}
