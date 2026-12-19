import {
  Card,
  CardHeader,
  Chip,
  cx,
  EmptyState,
  Table,
  TableCell,
  TableHeaderCell,
  TableRow,
} from "@clearfile/ui";
import { DemoButton } from "../../../../../../components/demo-button";
import { LinkButton } from "../../../../../../components/link-button";
import { addCreditAction } from "../../../../../../features/money-gate/actions";
import { ActionForm } from "../../../../../../features/money-gate/components/action-form";
import { SubmitButton } from "../../../../../../features/money-gate/components/submit-button";
import { MONEY_OFF_MESSAGE } from "../../../../../../lib/live-mode";
import type { FeesModel } from "../../../../../../lib/settlement-fees";

const th = "max-md:px-2";
const td = "max-md:px-2 max-md:py-3";

/** Every fee against its limit, grouped the way the rules group them. A credit button cures an overage. */
export function FeesCard({
  fees,
  fileId,
  actionsOff = false,
}: {
  fees: FeesModel;
  fileId: string;
  /** True in a live workspace, where money actions are not switched on yet. */
  actionsOff?: boolean;
}) {
  return (
    <Card
      as="section"
      id="fees"
      aria-labelledby="fees-title"
      padding="none"
      className="scroll-mt-6"
    >
      <CardHeader
        id="fees-title"
        title="Loan Estimate and Closing Disclosure"
        actions={<LinkButton href="/money">Money gate</LinkButton>}
      />
      {fees.status !== "ready" ? (
        <EmptyState icon="alert" title="The fees have not been read yet">
          {fees.reason} Until they are, the amount over the limit is unknown, never zero.
        </EmptyState>
      ) : (
        <>
          <Table caption="Fees on the Loan Estimate against the Closing Disclosure, with their limits">
            <thead>
              <tr>
                <TableHeaderCell className={th}>Fee</TableHeaderCell>
                <TableHeaderCell className={cx(th, "text-right max-md:hidden")}>
                  Loan Estimate
                </TableHeaderCell>
                <TableHeaderCell className={cx(th, "text-right")}>
                  <span className="md:hidden">CD</span>
                  <span className="max-md:hidden">Closing Disclosure</span>
                </TableHeaderCell>
                <TableHeaderCell className={cx(th, "text-right")}>Change</TableHeaderCell>
                <TableHeaderCell className={cx(th, "max-md:hidden")}>Limit</TableHeaderCell>
                <TableHeaderCell className={th}>Result</TableHeaderCell>
              </tr>
            </thead>
            {fees.groups.map((group) => (
              <tbody key={group.bucket}>
                <tr className="border-t border-line bg-hover">
                  <th
                    scope="rowgroup"
                    colSpan={6}
                    className="px-5 py-2 text-left text-xs font-medium text-muted max-md:px-2"
                  >
                    {group.title}
                  </th>
                </tr>
                {group.rows.map((row) => (
                  <TableRow key={row.id} className={cx(row.flagged && "bg-attention")}>
                    <TableCell className={cx(td, row.flagged && "font-medium")}>
                      {row.label}
                      <span className="block text-xs font-normal text-muted md:hidden">
                        {row.limit}
                      </span>
                    </TableCell>
                    <TableCell className={cx(td, "text-right max-md:hidden")}>
                      {row.estimated}
                    </TableCell>
                    <TableCell className={cx(td, "text-right")}>{row.final}</TableCell>
                    <TableCell
                      className={cx(td, "text-right", row.rose && "font-medium text-review-fg")}
                    >
                      {row.change}
                    </TableCell>
                    <TableCell className={cx(td, "text-muted max-md:hidden")}>
                      {row.limit}
                    </TableCell>
                    <TableCell className={td}>
                      <Chip tone={row.result.tone} className="whitespace-normal!">
                        {row.result.label}
                      </Chip>
                    </TableCell>
                  </TableRow>
                ))}
              </tbody>
            ))}
          </Table>
          <div className="flex flex-wrap items-center gap-3 border-t border-line bg-row-hover px-5 py-4">
            <p className="m-0 min-w-0 flex-1 basis-72 text-[13px] text-muted">{fees.note}</p>
            <DemoButton note="Asking the lender to reissue the Closing Disclosure is not built yet. Use the credit to keep the date.">
              Ask lender to update the CD
            </DemoButton>
            {fees.canAddCredit && actionsOff ? (
              <p className="m-0 text-[13px] text-muted">{MONEY_OFF_MESSAGE}</p>
            ) : fees.canAddCredit ? (
              <ActionForm action={addCreditAction} fileId={fileId}>
                <SubmitButton variant="primary">Add {fees.owed} credit</SubmitButton>
              </ActionForm>
            ) : null}
          </div>
        </>
      )}
    </Card>
  );
}
