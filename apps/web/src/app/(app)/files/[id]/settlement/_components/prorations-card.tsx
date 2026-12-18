import {
  Card,
  CardHeader,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from "@clearfile/ui";
import type { ProrationRow } from "../../../../../../lib/settlement-view";

/** Tax and HOA dues split between seller and buyer by the days each owns. Unread means unknown. */
export function ProrationsCard({ rows }: { rows: readonly ProrationRow[] }) {
  return (
    <Card as="section" aria-labelledby="pr-title" padding="none">
      <CardHeader id="pr-title" title="Prorations" meta="Split by days owned" />
      <Table caption="Property tax and HOA dues, split between seller and buyer">
        <TableHead>
          <tr>
            <TableHeaderCell className="max-md:px-3">Item</TableHeaderCell>
            <TableHeaderCell className="text-right max-md:px-3">Seller share</TableHeaderCell>
            <TableHeaderCell className="text-right max-md:px-3">Buyer share</TableHeaderCell>
          </tr>
        </TableHead>
        <TableBody>
          {rows.map((row) => (
            <TableRow key={row.id}>
              <TableCell className="max-md:px-3">
                <span className="block font-medium">{row.label}</span>
                <span className="block text-xs text-muted">{row.basis}</span>
              </TableCell>
              <TableCell className="text-right font-medium max-md:px-3">
                {row.status === "ready" ? row.seller : "Unknown"}
              </TableCell>
              <TableCell className="text-right font-medium max-md:px-3">
                {row.status === "ready" ? row.buyer : "Unknown"}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <p className="m-0 border-t border-line px-5 py-3 text-xs text-muted">
        Each share is the part of the bill for the days that person owns the property. Amounts are
        rounded to the cent by code, and both lines update if the closing date moves.
      </p>
    </Card>
  );
}
