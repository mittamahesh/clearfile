import { Callout, Card, EmptyState, ErrorState, SkeletonRows } from "@clearfile/ui";
import type { Metadata } from "next";
import { InboxDetailPane } from "../../../components/inbox/inbox-detail";
import { InboxList } from "../../../components/inbox/inbox-list";
import { SimulateInbound } from "../../../components/inbox/simulate-inbound";
import { LinkButton } from "../../../components/link-button";
import { PageHeader } from "../../../components/page-header";
import { parseDemoState } from "../../../lib/demo-state";
import { getWorkspace } from "../../../lib/runtime";
import { inboundChoices } from "../../../lib/workspace/commands";
import { inboxDetail, inboxRows } from "../../../lib/workspace/inbox-model";

export const metadata: Metadata = { title: "Inbox" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function InboxPage({ searchParams }: Props) {
  const query = await searchParams;
  const state = parseDemoState(query.state);
  const rt = await getWorkspace();
  const rows = inboxRows(rt.ctx);
  const asked = typeof query.email === "string" ? query.email : null;
  const selected = asked === null ? null : inboxDetail(rt.ctx, asked);
  const shown = selected ?? (rows[0] ? inboxDetail(rt.ctx, rows[0].emailId) : null);
  // On a phone, one pane at a time: the list, or the email that was opened.
  const detailOnly = selected !== null;
  // The demo emails are for the demo. A live office has none to bring in.
  const live = rt.workspace === "live";

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Inbox"
        subtitle="Email the assistant sorted overnight, and what became of each one."
        actions={live ? undefined : <SimulateInbound choices={inboundChoices(rt)} />}
      />
      <Callout tone="info" title="The inbox agent can only classify and draft. It can never send.">
        It says where an email belongs and what looks wrong. It cannot reply, forward, approve or
        pay. Anything it is unsure about, or that looks like fraud, goes to a person.
      </Callout>

      {state === "loading" ? (
        <Card padding="none">
          <SkeletonRows rows={5} label="Loading the inbox" />
        </Card>
      ) : null}
      {state === "error" ? (
        <Card padding="none">
          <ErrorState
            title="We could not load the inbox"
            action={<LinkButton href="/inbox">Try again</LinkButton>}
          >
            Nothing was lost. Check your connection and try again.
          </ErrorState>
        </Card>
      ) : null}
      {state === "empty" || (state === "ready" && rows.length === 0) ? (
        <Card padding="none">
          <EmptyState icon="inbox" title="No email yet">
            {live
              ? "Mail the assistant sorts shows up here."
              : "Mail the assistant sorts shows up here. Use Simulate inbound to bring a demo email in."}
          </EmptyState>
        </Card>
      ) : null}
      {state === "ready" && rows.length > 0 ? (
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
          <div className={detailOnly ? "hidden lg:block" : undefined}>
            <Card padding="none" className="max-lg:border-0 max-lg:bg-transparent">
              <InboxList rows={rows} selectedId={shown?.emailId ?? null} />
            </Card>
          </div>
          <div className={detailOnly ? undefined : "hidden lg:block"}>
            {detailOnly ? (
              <div className="mb-3 lg:hidden">
                <LinkButton href="/inbox">Back to the inbox</LinkButton>
              </div>
            ) : null}
            {shown ? <InboxDetailPane detail={shown} /> : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
