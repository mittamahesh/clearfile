import { can } from "@clearfile/core";
import { Callout, Card, Chip, ProgressStepper } from "@clearfile/ui";
import { isNewFileId, SAMPLE_LABEL } from "@clearfile/workflows";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ClosingBrief } from "../../../../components/brief/closing-brief";
import { ActivityCard } from "../../../../components/files/activity-card";
import { ContactsCard } from "../../../../components/files/contacts-card";
import { DocumentsCard } from "../../../../components/files/documents-card";
import { DropSummaryCard } from "../../../../components/files/drop-summary";
import { DropZone } from "../../../../components/files/drop-zone";
import { FileStatePanel } from "../../../../components/files/file-state-panel";
import { FollowUpsCard } from "../../../../components/files/follow-ups-card";
import { OpenItemsCard } from "../../../../components/files/open-items-card";
import { PayoffCard } from "../../../../components/files/payoff-card";
import { RequirementsCard } from "../../../../components/files/requirements-card";
import { ResaleCard } from "../../../../components/files/resale-card";
import { LinkButton } from "../../../../components/link-button";
import { PageHeader } from "../../../../components/page-header";
import { ReviewPanel } from "../../../../components/review/review-panel";
import { RemoveSampleFile } from "../../../../components/sample/sample-file-buttons";
import { ScrollToHash } from "../../../../components/scroll-to-hash";
import { getActor } from "../../../../lib/actor";
import { buildBrief } from "../../../../lib/brief";
import { resolveFileId } from "../../../../lib/file-resolve";
import { activityRows, fileSubtitle } from "../../../../lib/file-view";
import { isLiveMode } from "../../../../lib/live-mode";
import { sendingView } from "../../../../lib/mail-config";
import { getWorkspace } from "../../../../lib/runtime";
import { STAGE_STEPS } from "../../../../lib/stages";
import { fileActivity } from "../../../../lib/workspace/activity";
import { nowLocal, todayLocal } from "../../../../lib/workspace/basics";
import { CONTACT_CHOICES, contactRows } from "../../../../lib/workspace/contact-commands";
import { buildDropSummary } from "../../../../lib/workspace/drop-model";
import {
  followUpsFor,
  openItemsFor,
  reviewDocumentId,
} from "../../../../lib/workspace/file-extras";
import { buildFileDetail } from "../../../../lib/workspace/file-model";
import { buildStateModel } from "../../../../lib/workspace/file-state";
import { intakeModel } from "../../../../lib/workspace/intake-model";
import { buildPayoffSection } from "../../../../lib/workspace/payoff-model";
import { buildResaleModel } from "../../../../lib/workspace/resale-model";
import { buildReviewModel } from "../../../../lib/workspace/review-model";
import { makeStatusToken } from "../../../../lib/workspace/status-token";

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const rt = await getWorkspace();
  const id = resolveFileId(rt.ctx, (await params).id) ?? "";
  return { title: rt.ctx.store.files.get(rt.ctx.tenantId, id)?.address ?? "File" };
}

export default async function FilePage({ params, searchParams }: Props) {
  const [param, query, rt, actor] = [
    (await params).id,
    await searchParams,
    await getWorkspace(),
    await getActor(),
  ];
  // A link may carry the file's id or the address slug the money screens use.
  const id = resolveFileId(rt.ctx, param) ?? param;
  const file = buildFileDetail(rt.ctx, id);
  const record = rt.ctx.store.files.get(rt.ctx.tenantId, id);
  if (!file || !record) notFound();
  const requested = typeof query.doc === "string" ? query.doc : null;
  const docId = reviewDocumentId(rt.ctx, id, requested);
  const review = docId === null ? null : buildReviewModel(rt.ctx, docId);
  const followUps = followUpsFor(rt.ctx, id);
  // Payoff details are typed in a live workspace. The demo's files come with theirs.
  const payoff = isLiveMode() ? buildPayoffSection(rt.ctx, id, actor) : null;
  const fileState = buildStateModel(rt, id, actor);
  const resale = buildResaleModel(rt.ctx, id, actor, todayLocal());
  const brief = buildBrief(rt.ctx, id);
  const sending = sendingView(rt.workspace, process.env);
  const mayUpload = can(actor, "document:upload", { tenantId: rt.ctx.tenantId, fileId: id });

  return (
    <div className="flex flex-col gap-6">
      <ScrollToHash />
      <PageHeader
        title={file.address}
        crumbs={[{ label: "Files", href: "/files" }, { label: file.address }]}
        chips={
          <>
            <Chip tone={file.brief.tone}>{file.brief.label}</Chip>
            {file.sample === true ? <Chip tone="info">{SAMPLE_LABEL}</Chip> : null}
          </>
        }
        subtitle={fileSubtitle(file)}
        actions={
          <>
            <LinkButton href={`/files/${file.id}/settlement`}>Settlement</LinkButton>
            <LinkButton href={`/status/${makeStatusToken(file.id, record.closingDate)}?preview=1`}>
              Client view
            </LinkButton>
          </>
        }
      />

      {file.sample === true ? (
        <Callout tone="info" title={SAMPLE_LABEL}>
          <span className="flex flex-wrap items-center gap-3">
            Every name, number and document here is made up, and it was read from recorded answers,
            so no AI was used. Remove it when you have seen enough.
            <RemoveSampleFile fileId={file.id} />
          </span>
        </Callout>
      ) : null}

      {record.stage === "intake" && (isNewFileId(record.id) || intakeModel(rt.ctx, id) !== null) ? (
        <Callout tone="info" title="This file has not started yet">
          <span className="flex flex-wrap items-center gap-3">
            Check its details, then start it to build the checklist.
            <LinkButton href={`/files/new?file=${record.id}`}>
              Finish and start this file
            </LinkButton>
          </span>
        </Callout>
      ) : null}

      {brief === null ? null : (
        <ClosingBrief brief={brief} canSend={sending.kind === "demo" || sending.kind === "ready"} />
      )}

      <h2 className="m-0 mt-2 text-base font-medium">Everything on this file</h2>

      <Card as="section" aria-label="File stages" padding="lg">
        <ProgressStepper
          steps={STAGE_STEPS}
          current={file.stageIndex}
          label="Stages of this file"
        />
      </Card>

      {fileState === null ? null : <FileStatePanel model={fileState} />}

      <div className="grid items-start gap-6 lg:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-6">
          <RequirementsCard
            fileId={file.id}
            requirements={file.requirements}
            canChase={file.requirements.some((r) => r.state === "waiting")}
          />
          <OpenItemsCard items={openItemsFor(rt.ctx, id)} />
        </div>
        <div className="flex min-w-0 flex-col gap-6">
          {mayUpload && rt.mode === "live" ? (
            <DropZone
              fileId={file.id}
              heading="Drop more documents"
              intro="Drop several PDFs at once. Each one is sorted by what it is, read, and checked against this file's checklist."
            />
          ) : null}
          <DocumentsCard
            fileId={file.id}
            documents={file.documents}
            selectedId={docId}
            upload={mayUpload ? { liveAi: rt.mode === "live" } : null}
          />
          <DropSummaryCard
            fileId={file.id}
            summary={buildDropSummary(rt.ctx, id)}
            mayConfirm={can(actor, "file:advance", { tenantId: rt.ctx.tenantId, fileId: id })}
          />
          <ResaleCard
            fileId={file.id}
            read={resale?.summary != null}
            flags={resale?.summary == null ? null : resale.flags.length}
          />
          <FollowUpsCard rows={followUps} sending={sending} />
          {isLiveMode() ? (
            <ContactsCard
              fileId={file.id}
              rows={contactRows(rt.ctx, id)}
              choices={CONTACT_CHOICES}
              mayEnter={can(actor, "file:advance", { tenantId: rt.ctx.tenantId, fileId: id })}
            />
          ) : null}
        </div>
      </div>

      {payoff === null ? null : <PayoffCard model={payoff} />}

      {review ? <ReviewPanel key={review.documentId} model={review} /> : null}

      <ActivityCard rows={activityRows(fileActivity(rt.ctx, id), nowLocal())} />
    </div>
  );
}
