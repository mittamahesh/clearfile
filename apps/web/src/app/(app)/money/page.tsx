import {
  Card,
  EmptyState,
  ErrorState,
  Skeleton,
  SkeletonRows,
  Stat,
  StatGroup,
} from "@clearfile/ui";
import type { Metadata } from "next";
import { LinkButton } from "../../../components/link-button";
import { PageHeader } from "../../../components/page-header";
import { ResetDemo } from "../../../components/reset-demo";
import { GateDetail } from "../../../features/money-gate/components/gate-detail";
import { ReleaseListCard } from "../../../features/money-gate/components/release-list";

import { LOCK_COPY } from "../../../features/money-gate/gate-copy";
import { buildGateModel } from "../../../features/money-gate/gate-model";
import { buildReleaseList, countReleases } from "../../../features/money-gate/release-list";
import { getActingRole } from "../../../lib/auth/current";
import { parseDemoState } from "../../../lib/demo-state";
import { resolveFileId } from "../../../lib/file-resolve";
import { isLiveMode, MONEY_OFF_MESSAGE } from "../../../lib/live-mode";
import { getMoneyWorkspace } from "../../../lib/runtime";

export const metadata: Metadata = { title: "Money gate" };
export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const first = (value: string | string[] | undefined): string | undefined =>
  Array.isArray(value) ? value[0] : value;

function Header() {
  return <PageHeader title="Money gate" subtitle={LOCK_COPY} />;
}

function Preview({ state }: { state: "loading" | "empty" | "error" }) {
  return (
    <div className="flex flex-col gap-6">
      <Header />
      <Card as="section" aria-labelledby="releases-state" padding="none">
        <h2 id="releases-state" className="m-0 px-5 pt-4 text-base font-medium">
          Releases
        </h2>
        {state === "loading" ? (
          <div aria-busy="true">
            <SkeletonRows label="Loading releases" />
          </div>
        ) : null}
        {state === "empty" ? (
          <EmptyState icon="money" title="No payoffs are waiting">
            When a file has a payoff to pay, its release shows up here with every check.
          </EmptyState>
        ) : null}
        {state === "error" ? (
          <ErrorState
            title="We could not load the money gate"
            action={<LinkButton href="/money">Try again</LinkButton>}
          >
            Nothing was released. Your files are safe. Try again in a moment.
          </ErrorState>
        ) : null}
      </Card>
      {state === "loading" ? <Skeleton className="h-64 w-full rounded-card" /> : null}
    </div>
  );
}

export default async function MoneyPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const state = parseDemoState(params.state);
  if (state !== "ready") return <Preview state={state} />;

  const rt = await getMoneyWorkspace();
  const live = isLiveMode();
  const role = await getActingRole();
  const rows = buildReleaseList(rt, role);
  const wanted = first(params.file);
  const chosen = wanted ? resolveFileId(rt.ctx, wanted) : null;
  // Without a choice, open the first release that has instructions to check. A release that has
  // moved on never goes back to "waiting", so the screen stays put while someone works through it.
  const fallback = rows.find((r) => r.status.tone !== "waiting") ?? rows[0];
  const fileId = chosen ?? fallback?.fileId;
  const gate = fileId === undefined ? null : buildGateModel(rt, fileId, role);
  const counts = countReleases(rows);

  return (
    <div className="flex flex-col gap-6">
      <Header />
      {rows.length === 0 || gate === null ? (
        <Card padding="none">
          <EmptyState icon="money" title="No payoffs are waiting">
            When a file has a payoff to pay, its release shows up here with every check.
          </EmptyState>
        </Card>
      ) : (
        <>
          <StatGroup aria-label="Releases by status">
            <Stat label="Held" value={counts.held} hint="Need a phone check" />
            <Stat
              label="Need approvals"
              value={counts.needsApproval}
              hint="Verified, not yet approved"
            />
            <Stat label="Waiting" value={counts.waiting} hint="On documents" />
            <Stat label="Ready" value={counts.ready} hint="Every check passes" />
          </StatGroup>
          <ReleaseListCard rows={rows} selected={gate.ok ? gate.model.fileId : (fileId ?? "")} />
          {live ? (
            <Card padding="none">
              <EmptyState icon="money" title="Money actions are off">
                {MONEY_OFF_MESSAGE}
              </EmptyState>
            </Card>
          ) : gate.ok ? (
            <GateDetail model={gate.model} />
          ) : (
            <Card padding="none">
              <ErrorState title="This release could not be checked">{gate.reason}</ErrorState>
            </Card>
          )}
          {live ? null : (
            <ResetDemo note="This is a demo workspace. Nothing here is sent to a bank, and starting over only restores the sample files." />
          )}
        </>
      )}
    </div>
  );
}
