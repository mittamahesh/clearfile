import { notFound } from "next/navigation";
import { StatusPageView } from "../../../components/status/status-view";
import { getWorkspace } from "../../../lib/runtime";
import { buildStatusView } from "../../../lib/status-view";
import { NOW } from "../../../lib/workspace/basics";
import { buildFileDetail } from "../../../lib/workspace/file-model";
import { fileForToken } from "../../../lib/workspace/status-token";
import { closerOf } from "../../../lib/workspace/team";

type Props = {
  params: Promise<{ token: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

/** A signed link opens one file, read-only. A link that does not verify looks like any dead link. */
export default async function StatusPage({ params, searchParams }: Props) {
  const rt = await getWorkspace();
  const fileId = fileForToken(rt.ctx, (await params).token);
  const file = fileId === null ? null : buildFileDetail(rt.ctx, fileId);
  if (fileId === null || file === null) notFound();
  const preview = (await searchParams).preview !== undefined;
  const tenant = rt.ctx.store.tenants.get(rt.ctx.tenantId)?.name ?? "Your title company";
  return (
    <StatusPageView
      view={buildStatusView(file, tenant, closerOf(rt.ctx), NOW)}
      previewHref={preview ? `/files/${fileId}` : undefined}
    />
  );
}
