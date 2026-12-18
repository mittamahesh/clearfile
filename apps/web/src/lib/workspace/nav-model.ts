import type { WorkflowContext } from "@clearfile/workflows";
import type { Command } from "../command-search";
import { listFileCards } from "./file-model";
import { buildQueueItems } from "./queue-model";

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
