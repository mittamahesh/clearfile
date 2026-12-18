import { Card, CardHeader, EmptyState, Stat, StatGroup } from "@clearfile/ui";
import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "../../../components/page-header";
import { getWorkspace } from "../../../lib/runtime";
import { buildReports, readsSentence } from "../../../lib/workspace/reports-model";

export const metadata: Metadata = { title: "Reports" };

function Bars({ rows, label }: { rows: { label: string; count: number }[]; label: string }) {
  const max = Math.max(1, ...rows.map((row) => row.count));
  return (
    <ul aria-label={label} className="m-0 flex list-none flex-col gap-2.5 p-0 px-5 pb-5">
      {rows.map((row) => (
        <li
          key={row.label}
          className="grid grid-cols-[8.5rem_minmax(0,1fr)_2rem] items-center gap-3 text-[13px]"
        >
          <span className="text-muted">{row.label}</span>
          <span aria-hidden="true" className="h-2 rounded-pill bg-track">
            <span
              className="block h-2 rounded-pill bg-indigo-600"
              style={{ width: `${(row.count / max) * 100}%` }}
            />
          </span>
          <span className="text-right font-medium">{row.count}</span>
        </li>
      ))}
    </ul>
  );
}

export default async function ReportsPage() {
  const rt = await getWorkspace();
  const report = buildReports(rt.ctx);
  const { reads } = report;
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Reports"
        subtitle="How files move through your office. These numbers are worked out live from the workspace."
      />
      <StatGroup aria-label="At a glance">
        <Stat label="Files open" value={report.totalFiles} hint="Across all stages" />
        <Stat label="Needs a person" value={report.queueTotal} hint="Items in the queue" />
        <Stat label="Follow-ups to approve" value={report.drafts.length} hint="Drafted, not sent" />
        <Stat
          label="Values sent to a person"
          value={reads.waitingForAPerson}
          hint="Still unsettled"
        />
      </StatGroup>
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <Card as="section" aria-labelledby="by-stage" padding="none">
          <CardHeader id="by-stage" title="Files by stage" />
          <Bars
            rows={report.filesByStage.map((s) => ({ label: s.stage, count: s.count }))}
            label="Files by stage"
          />
        </Card>
        <Card as="section" aria-labelledby="ages" padding="none">
          <CardHeader id="ages" title="Queue by age" meta="Against the due date" />
          <Bars rows={report.queueAges} label="Queue by age" />
        </Card>
        <Card as="section" aria-labelledby="drafts" padding="none">
          <CardHeader
            id="drafts"
            title="Drafts awaiting approval"
            meta={`${report.drafts.length}`}
          />
          {report.drafts.length === 0 ? (
            <EmptyState icon="inbox" title="Nothing waiting">
              Every follow-up has been approved or none has been drafted yet.
            </EmptyState>
          ) : (
            <ul className="m-0 list-none p-0">
              {report.drafts.map((draft) => (
                <li key={draft.id} className="border-t border-line px-5 py-3 text-[13px]">
                  <p className="m-0 font-medium">{draft.subject}</p>
                  <p className="m-0 text-xs text-muted">
                    To {draft.to} · {draft.address}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card as="section" aria-labelledby="reads" padding="none">
          <CardHeader id="reads" title="AI reads" meta={readsSentence(reads)} />
          <dl className="m-0 grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-2 px-5 pb-5 text-[13px]">
            <dt className="text-muted">Accepted: all three reads agreed</dt>
            <dd className="m-0 text-right font-medium">{reads.byThreeReads}</dd>
            <dt className="text-muted">Entered or chosen by a person</dt>
            <dd className="m-0 text-right font-medium">{reads.byAPerson}</dd>
            <dt className="text-muted">Sent to a person and still open</dt>
            <dd className="m-0 text-right font-medium">{reads.waitingForAPerson}</dd>
          </dl>
          <p className="m-0 border-t border-line px-5 py-3 text-xs text-muted">
            Nothing the reads disagreed on is accepted on its own.{" "}
            <Link href="/files" className="underline">
              Open a file
            </Link>{" "}
            to see the quotes.
          </p>
        </Card>
      </div>
    </div>
  );
}
