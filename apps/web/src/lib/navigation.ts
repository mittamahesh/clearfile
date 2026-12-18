import type { IconName } from "@clearfile/ui";

export type NavId = "today" | "files" | "inbox" | "money" | "reports" | "settings";

export type NavEntry = {
  id: NavId;
  label: string;
  href: string;
  icon: IconName;
  badge?: { count: number; tone: "info" | "danger"; label: string };
};

/** Counts for the badges, worked out from the workspace on the server. */
export type NavCounts = { needYou: number; held: number };

/** The main screens. The two badges come from the workspace, so they change as work is done. */
export function navEntries(counts: NavCounts): NavEntry[] {
  const entries: NavEntry[] = [
    { id: "today", label: "Today", href: "/", icon: "today" },
    { id: "files", label: "Files", href: "/files", icon: "files" },
    { id: "inbox", label: "Inbox", href: "/inbox", icon: "inbox" },
    { id: "money", label: "Money gate", href: "/money", icon: "money" },
    { id: "reports", label: "Reports", href: "/reports", icon: "reports" },
    { id: "settings", label: "Settings", href: "/settings", icon: "settings" },
  ];
  return entries.map((entry) => {
    if (entry.id === "today" && counts.needYou > 0) {
      return { ...entry, badge: { count: counts.needYou, tone: "info", label: "need you" } };
    }
    if (entry.id === "money" && counts.held > 0) {
      return { ...entry, badge: { count: counts.held, tone: "danger", label: "held" } };
    }
    return entry;
  });
}

/** The four tabs on a phone. Reports and Settings live in the command palette. */
export const MOBILE_NAV_IDS: readonly NavId[] = ["today", "files", "inbox", "money"];

/** Which nav entry owns this path. "/files/new" belongs to Files. */
export function activeNavId(pathname: string): NavId | null {
  if (pathname === "/") return "today";
  const match = navEntries({ needYou: 0, held: 0 }).find(
    (entry) =>
      entry.href !== "/" && (pathname === entry.href || pathname.startsWith(`${entry.href}/`)),
  );
  return match?.id ?? null;
}
