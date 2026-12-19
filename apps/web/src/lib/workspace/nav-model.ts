import type { WorkflowContext } from "@clearfile/workflows";
import type { Command } from "../command-search";
import { documentName, documentTitle } from "./documents";
import { listFileCards } from "./file-model";
import { buildQueueItems } from "./queue-model";
import { memberOf, staff } from "./team";

export type NavBadges = {
  /** Open items waiting on a person. */
  needYou: number;
  /** Items that hold money. */
  held: number;
};

export function navBadges(ctx: WorkflowContext): NavBadges {
  return {
    needYou: buildQueueItems(ctx).length,
    held: listFileCards(ctx).filter((file) => file.status.tone === "held").length,
  };
}

/** What the search palette can jump to: every file, by address and by the people on it. */
export function fileCommands(ctx: WorkflowContext): Command[] {
  return listFileCards(ctx).map((file) => ({
    id: `file-${file.id}`,
    group: "Files",
    label: file.address,
    hint: `${file.buyer} · ${file.status.label}`,
    href: `/files/${file.id}`,
    keywords: `${file.buyer} ${file.seller} ${file.lender}`,
  }));
}

/** The team, found by name or role. There is no page for one person, so each opens Settings. */
export function peopleCommands(
  ctx: WorkflowContext,
  /** Who can sign in now. The workspace keeps a record for people since removed: leave them out. */
  active: ReadonlySet<string> | null = null,
): Command[] {
  return staff(ctx)
    .filter((user) => active === null || active.has(user.id))
    .map((user) => {
      const member = memberOf(user);
      return {
        id: `person-${user.id}`,
        group: "People",
        label: member.name,
        hint: `Team member · ${member.role}`,
        href: "/settings",
        keywords: member.role,
      };
    });
}

/** Most documents the palette carries, newest last, so a big office never bloats every page. */
export const PALETTE_DOCUMENT_LIMIT = 300;

/** Documents found by the name a person sees (an upload keeps its file name) or by their type. */
export function documentCommands(ctx: WorkflowContext): Command[] {
  return ctx.store.documents
    .list(ctx.tenantId)
    .slice(-PALETTE_DOCUMENT_LIMIT)
    .map((doc) => {
      const address = ctx.store.files.get(ctx.tenantId, doc.fileId)?.address ?? "A file";
      // Only a document that has been read has a review to open; the others open the file's list.
      const read = ctx.ledger.readings[doc.id] !== undefined;
      return {
        id: `doc-${doc.id}`,
        group: "Documents",
        label: documentTitle(ctx, doc),
        hint: `${address} · ${documentName(doc)}`,
        href: read ? `/files/${doc.fileId}?doc=${doc.id}#review` : `/files/${doc.fileId}#docs`,
        keywords: doc.kind,
      };
    });
}

/** Everything the palette can find besides the screens: files, then people, then documents. */
export function paletteCommands(
  ctx: WorkflowContext,
  active: ReadonlySet<string> | null = null,
): Command[] {
  return [...fileCommands(ctx), ...peopleCommands(ctx, active), ...documentCommands(ctx)];
}
