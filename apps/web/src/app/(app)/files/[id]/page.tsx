import { Card, Chip, ProgressStepper } from "@clearfile/ui";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ActivityCard } from "../../../../components/files/activity-card";
import { DocumentsCard } from "../../../../components/files/documents-card";
import { RequirementsCard } from "../../../../components/files/requirements-card";
import { ReviewPanel } from "../../../../components/files/review-panel";
import { LinkButton } from "../../../../components/link-button";
import { PageHeader } from "../../../../components/page-header";
import { DEMO_NOW, fileById } from "../../../../lib/demo-data";
import { activityRows, fileSubtitle } from "../../../../lib/file-view";
import { STAGE_STEPS } from "../../../../lib/stages";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const file = fileById((await params).id);
  return { title: file?.address ?? "File" };
}

export default async function FilePage({ params }: Props) {
  const file = fileById((await params).id);
  if (!file) notFound();
  const hasReview = Boolean(file.review);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={file.address}
        crumbs={[{ label: "Files", href: "/files" }, { label: file.address }]}
        chips={<Chip tone={file.status.tone}>{file.status.label}</Chip>}
        subtitle={fileSubtitle(file)}
        actions={
          <>
            <LinkButton href={`/files/${file.id}/settlement`}>Settlement</LinkButton>
            <LinkButton href={`/status/${file.statusToken}?preview=1`}>Client view</LinkButton>
          </>
        }
      />

      <Card as="section" aria-label="File stages" padding="lg">
        <ProgressStepper
          steps={STAGE_STEPS}
          current={file.stageIndex}
          label="Stages of this file"
        />
      </Card>

      <div className="grid items-start gap-6 lg:grid-cols-2 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
        <div className="flex min-w-0 flex-col gap-6">
          <RequirementsCard file={file} />
          {hasReview ? <DocumentsCard file={file} /> : null}
        </div>
        {hasReview ? <ReviewPanel file={file} /> : <DocumentsCard file={file} />}
      </div>

      <ActivityCard rows={activityRows(file.activity, DEMO_NOW)} />
    </div>
  );
}
