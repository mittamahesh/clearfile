import { Card, EmptyState, ErrorState, SkeletonRows } from "@clearfile/ui";
import type { Metadata } from "next";
import { FilesBrowser } from "../../../components/files/files-browser";
import { LinkButton } from "../../../components/link-button";
import { PageHeader } from "../../../components/page-header";
import { FILES } from "../../../lib/demo-data";
import { parseDemoState } from "../../../lib/demo-state";

export const metadata: Metadata = { title: "Files" };

export default async function FilesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const state = parseDemoState((await searchParams).state);
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Files"
        subtitle="Every file in progress at Maple Title. Search by address, person or lender."
      />
      {state === "ready" ? <FilesBrowser files={FILES} /> : null}
      {state === "loading" ? (
        <Card padding="none">
          <SkeletonRows rows={6} label="Loading files" />
        </Card>
      ) : null}
      {state === "empty" ? (
        <Card padding="none">
          <EmptyState
            icon="files"
            title="No files yet"
            action={<LinkButton href="/files/new">Start a file from a contract</LinkButton>}
          >
            Drop in a contract and the assistant builds the checklist for you.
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
