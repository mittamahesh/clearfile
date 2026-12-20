import { Card, CardHeader } from "@clearfile/ui";
import type { ResaleModel } from "../../lib/workspace/resale-model";
import { FactItem } from "./fact-item";

/** The items of the resale certificate form, each with its quote and page. */
export function CertificateCard({
  fileId,
  rows,
  summary,
}: {
  fileId: string;
  rows: ResaleModel["certificate"];
  summary: NonNullable<ResaleModel["summary"]>;
}) {
  return (
    <Card as="section" aria-labelledby="resale-certificate" padding="none">
      <CardHeader
        id="resale-certificate"
        title="Resale certificate"
        meta={`${summary.accepted} of ${summary.items} items settled`}
      />
      <ul className="m-0 list-none p-0">
        {rows.map((row) => (
          <FactItem key={row.path} fileId={fileId} row={row} />
        ))}
      </ul>
    </Card>
  );
}
