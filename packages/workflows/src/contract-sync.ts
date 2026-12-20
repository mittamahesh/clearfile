import { buildChecklist, type Party, type TitleFile } from "@clearfile/core";
import { parseMoney } from "@clearfile/rules";
import { acceptedValue } from "./document-checks";
import { stateFromReading } from "./file-state";
import { money } from "./format";
import { NEW_FILE_TITLE } from "./new-file";
import { readingOf, type WorkflowContext } from "./state";

/**
 * A chosen closing date becomes the file's closing date. The due dates of its requirements are
 * worked out again from it (status and satisfied-by stay as they were); the three-day clock is
 * read from the file's closing date, so it follows. The change is written to the audit log.
 */
export function applyClosingDate(
  ctx: WorkflowContext,
  actorId: string,
  fileId: string,
  date: string,
): void {
  const file = ctx.store.files.get(ctx.tenantId, fileId);
  if (file === undefined || file.closingDate === date) return;
  const moved = { ...file, closingDate: date };
  ctx.store.files.put(ctx.tenantId, moved);
  const dueById = new Map(buildChecklist(moved).map((r) => [r.id, r.dueAt]));
  for (const req of ctx.store.requirements.list(ctx.tenantId)) {
    const dueAt = dueById.get(req.id);
    if (req.fileId === fileId && dueAt !== undefined) {
      ctx.store.requirements.put(ctx.tenantId, { ...req, dueAt });
    }
  }
  ctx.audit.record({
    tenantId: ctx.tenantId,
    actorId,
    action: "file.closing-date-changed",
    subject: { type: "file", id: fileId },
    before: file.closingDate,
    after: date,
  });
}

function withParty(parties: Party[], role: "buyer" | "seller", name: string): Party[] {
  const others = parties.filter((p) => p.role !== role);
  return [...others, { role, name }];
}

/**
 * While a file is still at intake, what a person has settled from its contract becomes the file:
 * the address, the buyer and seller as printed, the price and the closing date. Only accepted values
 * are used (read and proven, or entered by a person); an unknown value changes nothing, so a file
 * with no address stays "New file (address to confirm)". Every change is written to the audit log.
 */
export function syncFileFromContract(ctx: WorkflowContext, actorId: string, fileId: string): void {
  const file = ctx.store.files.get(ctx.tenantId, fileId);
  const reading = readingOf(ctx, fileId, "purchase-contract");
  if (file === undefined || reading === undefined || file.stage !== "intake") return;
  const changes: string[] = [];
  let next: TitleFile = file;
  const address = acceptedValue(reading, "property_address");
  if (address !== null && address !== file.address) {
    next = { ...next, address };
    changes.push(`address ${address}`);
  }
  // A state a person entered is theirs. Any other state follows the address, so a changed address
  // changes it, and an address with no state puts the file back to "assumed" for a person to confirm.
  if (address !== null && file.stateSource !== "entered" && file.stateSource !== undefined) {
    const found = stateFromReading(address);
    if (found.state !== file.state || found.stateSource !== file.stateSource) {
      next = { ...next, ...found };
      changes.push(
        `state ${found.state}${found.stateSource === "assumed" ? " (not in the address)" : ""}`,
      );
    }
  }
  for (const [role, key] of [
    ["buyer", "buyer_name"],
    ["seller", "seller_name"],
  ] as const) {
    const name = acceptedValue(reading, key);
    if (name !== null && !next.parties.some((p) => p.role === role && p.name === name)) {
      next = { ...next, parties: withParty(next.parties, role, name) };
      changes.push(`${role} ${name}`);
    }
  }
  const price = acceptedValue(reading, "purchase_price");
  const cents = price === null ? null : parseMoney(price);
  const facts = ctx.ledger.facts[fileId];
  if (cents?.ok && facts !== undefined && facts.purchasePriceCents !== cents.value) {
    facts.purchasePriceCents = cents.value;
    changes.push(`price ${money(cents.value)}`);
  }
  if (next !== file) ctx.store.files.put(ctx.tenantId, next);
  if (changes.length > 0) {
    ctx.audit.record({
      tenantId: ctx.tenantId,
      actorId,
      action: "file.details-from-contract",
      subject: { type: "file", id: fileId },
      before: file.address === NEW_FILE_TITLE ? "address to confirm" : file.address,
      after: changes.join(", "),
    });
  }
  const closing = acceptedValue(reading, "closing_date");
  if (closing !== null) applyClosingDate(ctx, actorId, fileId, closing);
}
