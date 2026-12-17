import { notFound } from "next/navigation";
import { StatusPageView } from "../../../components/status/status-view";
import { fileByToken } from "../../../lib/demo-data";
import { buildStatusView } from "../../../lib/status-view";

type Props = {
  params: Promise<{ token: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function StatusPage({ params, searchParams }: Props) {
  const file = fileByToken((await params).token);
  if (!file) notFound();
  const preview = (await searchParams).preview !== undefined;
  return (
    <StatusPageView
      view={buildStatusView(file)}
      previewHref={preview ? `/files/${file.id}` : undefined}
    />
  );
}
