import { Card, EmptyState, ErrorState, SkeletonRows } from "@clearfile/ui";
import type { Metadata } from "next";
import { FilesBrowser } from "../../../components/files/files-browser";
import { LinkButton } from "../../../components/link-button";
import { PageHeader } from "../../../components/page-header";
import { TrySampleFile } from "../../../components/sample/sample-file-buttons";
import { parseDemoState } from "../../../lib/demo-state";
import { getWorkspace } from "../../../lib/runtime";
import { listFileCards } from "../../../lib/workspace/file-model";

export const metadata: Metadata = { title: "Files" };

export default async function FilesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const state = parseDemoState((await searchParams).state);
  const rt = await getWorkspace();
  const files = listFileCards(rt.ctx);
  const tenant = rt.ctx.store.tenants.get(rt.ctx.tenantId)?.name ?? "your office";
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Files"
        subtitle={`Every file in progress at ${tenant}. Search by address, person or lender.`}
      />
      {state === "ready" && files.length > 0 ? <FilesBrowser files={files} /> : null}
      {state === "loading" ? (
        <Card padding="none">
          <SkeletonRows rows={6} label="Loading files" />
        </Card>
      ) : null}
      {state === "empty" || (state === "ready" && files.length === 0) ? (
        <Card padding="none">
          <EmptyState
            icon="files"
            title="No files yet"
            action={
              <div className="flex flex-wrap items-start justify-center gap-3">
                <LinkButton href="/files/new">Start a file from a contract</LinkButton>
                <TrySampleFile />
              </div>
            }
          >
            Drop in a contract and the assistant builds the checklist for you. Or try a made-up
            sample file to see what the work looks like.
          </EmptyState>
        </Card>
      ) : null}
      {state === "error" ? (
        <Card padding="none">
          <ErrorState
            title="We could not load your files"
            action={<LinkButton href="/files">Try again</LinkButton>}
          >
            Nothing was lost. Check your connection and try again.
          </ErrorState>
        </Card>
      ) : null}
    </div>
  );
}
