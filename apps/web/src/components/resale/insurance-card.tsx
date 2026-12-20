import {
  Card,
  CardHeader,
  Chip,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from "@clearfile/ui";
import type { ResaleModel } from "../../lib/workspace/resale-model";
import { FactItem } from "./fact-item";

/**
 * The insurance certificate: who is insured, each policy with its dates and limits, and whether it
 * is in force. The status comes from plain date checks against today and the closing date. Each
 * policy's quotes, pages and entry forms are under its name.
 */
export function InsuranceCard({
  fileId,
  model,
}: {
  fileId: string;
  model: Pick<ResaleModel, "insured" | "insuranceDate" | "policies">;
}) {
  const { insured, insuranceDate, policies } = model;
  return (
    <Card as="section" aria-labelledby="resale-insurance" padding="none">
      <CardHeader
        id="resale-insurance"
        title="Insurance certificate"
        meta={policies.length === 0 ? "No policies read" : `${policies.length} policies`}
      />
      <ul className="m-0 list-none p-0">
        {insured === null ? null : <FactItem fileId={fileId} row={insured} />}
        {insuranceDate === null ? null : <FactItem fileId={fileId} row={insuranceDate} />}
      </ul>
      {policies.length === 0 ? (
        <p className="m-0 border-t border-line px-5 py-3 text-[13px] text-muted">
          No policy was read from this package. That does not mean there is none.
        </p>
      ) : (
        <>
          <Table caption="Insurance policies and whether each is in force">
            <TableHead>
              <TableRow>
                <TableHeaderCell>Coverage</TableHeaderCell>
                <TableHeaderCell>Policy number</TableHeaderCell>
                <TableHeaderCell>Starts</TableHeaderCell>
                <TableHeaderCell>Ends</TableHeaderCell>
                <TableHeaderCell>Status</TableHeaderCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {policies.map((policy) => (
                <TableRow key={policy.id}>
                  <TableCell className="font-medium">{policy.label}</TableCell>
                  <TableCell>{policy.number.display}</TableCell>
                  <TableCell>{policy.effective.display}</TableCell>
                  <TableCell>{policy.expiry.display}</TableCell>
                  <TableCell>
                    <Chip tone={policy.status.tone}>{policy.status.label}</Chip>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          {policies.map((policy) => (
            <section
              key={policy.id}
              aria-label={`${policy.label} policy details`}
              className="border-t border-line"
            >
              <h3 className="m-0 px-5 pt-3 text-[13px] font-semibold">{policy.label}</h3>
              <p className="m-0 px-5 text-xs text-muted">{policy.status.note}</p>
              <ul className="m-0 list-none p-0">
                <FactItem fileId={fileId} row={policy.number} />
                <FactItem fileId={fileId} row={policy.effective} />
                <FactItem fileId={fileId} row={policy.expiry} />
                {policy.limits.map((limit) => (
                  <FactItem key={limit.amount.path} fileId={fileId} row={limit.amount} />
                ))}
              </ul>
            </section>
          ))}
        </>
      )}
    </Card>
  );
}
