import { Callout, Card } from "@clearfile/ui";
import type { ReactNode } from "react";
import { LinkButton } from "./link-button";
import { PageHeader } from "./page-header";

export type StubPageProps = {
  title: string;
  crumbs?: Array<{ label: string; href?: string }>;
  /** What this screen will do, in a sentence a title processor would say. */
  purpose: string;
  /** Which work package fills this in. Read by the next builder. */
  builtIn: string;
  children?: ReactNode;
};

/** A clearly labelled placeholder for a screen a later work package builds. */
export function StubPage({ title, crumbs, purpose, builtIn, children }: StubPageProps) {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={title} crumbs={crumbs ?? []} subtitle={purpose} />
      <Card padding="lg" className="max-w-2xl">
        <Callout tone="neutral" title="Not built yet">
          This screen is a placeholder. {builtIn}
        </Callout>
        {children}
        <div className="mt-5">
          <LinkButton href="/">Back to Today</LinkButton>
        </div>
      </Card>
    </div>
  );
}
