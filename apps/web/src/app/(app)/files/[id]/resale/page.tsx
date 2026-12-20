import { Callout, Card, CardHeader } from "@clearfile/ui";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageHeader } from "../../../../../components/page-header";
import { CertificateCard } from "../../../../../components/resale/certificate-card";
import { ChecklistCard } from "../../../../../components/resale/checklist-card";
import { FeesCard } from "../../../../../components/resale/fees-card";
import { FlagsCard } from "../../../../../components/resale/flags-card";
import { InsuranceCard } from "../../../../../components/resale/insurance-card";
import { ResaleUpload } from "../../../../../components/resale/upload-card";
import { getActor } from "../../../../../lib/actor";
import { resolveFileId } from "../../../../../lib/file-resolve";
import { getWorkspace } from "../../../../../lib/runtime";
import { todayLocal } from "../../../../../lib/workspace/basics";
import { buildResaleModel } from "../../../../../lib/workspace/resale-model";

type Props = { params: Promise<{ id: string }> };

export const metadata: Metadata = { title: "Resale package" };

export default async function ResalePage({ params }: Props) {
  const [{ id: param }, rt, actor] = [await params, await getWorkspace(), await getActor()];
  const id = resolveFileId(rt.ctx, param) ?? param;
  const model = buildResaleModel(rt.ctx, id, actor, todayLocal());
  if (model === null) notFound();
  const { summary } = model;
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Resale package"
        crumbs={[
          { label: "Files", href: "/files" },
          { label: model.address, href: `/files/${model.fileId}` },
          { label: "Resale package" },
        ]}
        subtitle={model.address}
      />
      <Callout tone="info" title="Read by the assistant, decided by you">
        Every value shows the words and the page it was read from. A value is settled only when two
        reads agree and the quote is on the page; otherwise it waits for a person. Nothing here is
        sent to anyone, and nothing is marked verified.
      </Callout>

      {summary === null ? null : (
        <Card as="section" aria-labelledby="resale-summary" padding="lg">
          <h2 id="resale-summary" className="m-0 text-base font-medium">
            {summary.fileName}
          </h2>
          <p className="m-0 mt-1 text-[13px] text-muted">
            {summary.pages} pages, read on {summary.readOn} for {summary.readBy}. Of {summary.items}{" "}
            certificate items, {summary.accepted} are settled, {summary.needsPerson} need a person
            and {summary.unknown} are unknown.
            {summary.scanPages > 0
              ? ` ${summary.scanPages} pages were scans, so nothing quoted from them is settled without you.`
              : ""}
          </p>
        </Card>
      )}

      {summary === null ? (
        <Card as="section" aria-labelledby="resale-read" padding="none">
          <CardHeader id="resale-read" title="Read a resale package" />
          {model.mayUpload ? (
            <ResaleUpload
              fileId={model.fileId}
              mode={rt.workspace === "live" ? "upload" : "sample"}
              replaces={false}
            />
          ) : (
            <p className="m-0 border-t border-line px-5 py-4 text-[13px] text-muted">
              You cannot upload documents on this file.
            </p>
          )}
        </Card>
      ) : (
        <>
          <FlagsCard flags={model.flags} />
          <div className="grid items-start gap-6 lg:grid-cols-2">
            <div className="flex min-w-0 flex-col gap-6">
              <ChecklistCard checklist={model.checklist} />
              <FeesCard fileId={model.fileId} fees={model.fees} />
            </div>
            <div className="flex min-w-0 flex-col gap-6">
              <InsuranceCard fileId={model.fileId} model={model} />
            </div>
          </div>
          <CertificateCard fileId={model.fileId} rows={model.certificate} summary={summary} />
          {model.mayUpload ? (
            <Card as="section" aria-labelledby="resale-again" padding="none">
              <CardHeader id="resale-again" title="Read another package" />
              <ResaleUpload
                fileId={model.fileId}
                mode={rt.workspace === "live" ? "upload" : "sample"}
                replaces
              />
            </Card>
          ) : null}
        </>
      )}
    </div>
  );
}
