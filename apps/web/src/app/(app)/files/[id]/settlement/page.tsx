import {
  Card,
  Chip,
  EmptyState,
  ErrorState,
  ProgressStepper,
  Stat,
  StatGroup,
} from "@clearfile/ui";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DemoButton } from "../../../../../components/demo-button";
import { LinkButton } from "../../../../../components/link-button";
import { PageHeader } from "../../../../../components/page-header";
import { ScrollToHash } from "../../../../../components/scroll-to-hash";
import { parseDemoState } from "../../../../../lib/demo-state";
import { isLiveMode } from "../../../../../lib/live-mode";
import { getMoneyWorkspace } from "../../../../../lib/runtime";
import { loadSettlementPage } from "../../../../../lib/settlement-page";
import type { SettlementModel } from "../../../../../lib/settlement-view";
import { STAGE_STEPS } from "../../../../../lib/stages";
import { ClockCard } from "./_components/clock-card";
import { FeesCard } from "./_components/fees-card";
import { PayoffCard } from "./_components/payoff-card";
import { ProrationsCard } from "./_components/prorations-card";
import { SettlementSkeleton } from "./_components/settlement-skeleton";
import { SignOffCard } from "./_components/signoff-card";
import { TrustCard } from "./_components/trust-card";

export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export const metadata: Metadata = { title: "Settlement" };

function Header({
  model,
}: {
  model: Pick<SettlementModel, "address" | "slug" | "stageIndex"> & { subtitle: string };
}) {
  const stage = STAGE_STEPS[model.stageIndex]?.label ?? "Unknown";
  return (
    <PageHeader
      title={model.address}
      crumbs={[
        { label: "Files", href: "/files" },
        { label: model.address, href: `/files/${model.slug}` },
        { label: "Settlement" },
      ]}
      chips={
        <Chip tone="review">{`Stage ${model.stageIndex + 1} of ${STAGE_STEPS.length}: ${stage.toLowerCase()}`}</Chip>
      }
      subtitle={model.subtitle}
      actions={
        <>
          <LinkButton href="/money">Money gate</LinkButton>
          <DemoButton note="Exporting the reconciliation is not built yet.">
            Export reconciliation
          </DemoButton>
        </>
      }
    />
  );
}

function Stats({ stats }: { stats: SettlementModel["stats"] }) {
  return (
    <StatGroup aria-label="Settlement at a glance">
      {stats.map((stat) => (
        <Stat key={stat.label} label={stat.label} value={stat.value} hint={stat.hint} />
      ))}
    </StatGroup>
  );
}

export default async function SettlementPage({ params, searchParams }: Props) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const state = parseDemoState(query.state);
  const rt = await getMoneyWorkspace();
  const page = loadSettlementPage(rt, id);
  if (!page.found) notFound();

  if (page.refused !== null) {
    return (
      <Card padding="none" className="mx-auto mt-8 max-w-xl">
        <ErrorState title="This settlement could not be worked out">{page.refused}</ErrorState>
      </Card>
    );
  }
  const { model } = page;

  if (state !== "ready") {
    return (
      <div className="flex flex-col gap-6">
        <Header model={model} />
        {state === "loading" ? <SettlementSkeleton /> : null}
        {state === "empty" ? (
          <Card padding="none">
            <EmptyState icon="files" title="Nothing to reconcile yet">
              Once the lender's Closing Disclosure and the payoff, tax and HOA documents are read,
              the numbers line up here.
            </EmptyState>
          </Card>
        ) : null}
        {state === "error" ? (
          <Card padding="none">
            <ErrorState
              title="We could not load this settlement"
              action={<LinkButton href={`/files/${model.slug}/settlement`}>Try again</LinkButton>}
            >
              Nothing was changed. Try again in a moment.
            </ErrorState>
          </Card>
        ) : null}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <ScrollToHash />
      <Header model={model} />
      <Card as="section" aria-label="File stages" padding="lg">
        <ProgressStepper
          steps={STAGE_STEPS}
          current={model.stageIndex}
          label="Stages of this file"
        />
      </Card>
      <Stats stats={model.stats} />
      <SignOffCard
        blockers={model.blockers}
        canSignOff={model.canSignOff}
        signedOff={model.signedOff}
        fileId={model.fileId}
        actionsOff={isLiveMode()}
      />
      <FeesCard fees={model.fees} fileId={model.fileId} actionsOff={isLiveMode()} />
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <ClockCard clock={model.clock} />
        <ProrationsCard rows={model.prorations} />
      </div>
      <div className="grid items-start gap-6 lg:grid-cols-2">
        {model.payoff ? (
          <PayoffCard payoff={model.payoff} fileHref={`/files/${model.slug}`} />
        ) : null}
        <TrustCard trust={model.trust} wide={model.payoff === null} />
      </div>
    </div>
  );
}
