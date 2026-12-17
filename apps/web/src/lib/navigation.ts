import type { IconName } from "@clearfile/ui";
import { QUEUE_ITEMS } from "./demo-data";
import { REASONS } from "./queue-view";

export type NavId = "today" | "files" | "inbox" | "money" | "reports" | "settings";

export type NavEntry = {
  id: NavId;
  label: string;
  href: string;
  icon: IconName;
  /** True when the screen is a placeholder for later work. */
  placeholder: boolean;
  badge?: { count: number; tone: "info" | "danger"; label: string };
};

const heldCount = QUEUE_ITEMS.filter((item) => REASONS[item.reason].tone === "held").length;

export const NAV_ENTRIES: readonly NavEntry[] = [
  {
    id: "today",
    label: "Today",
    href: "/",
    icon: "today",
    placeholder: false,
    badge: { count: QUEUE_ITEMS.length, tone: "info", label: "need you" },
  },
  { id: "files", label: "Files", href: "/files", icon: "files", placeholder: false },
  { id: "inbox", label: "Inbox", href: "/inbox", icon: "inbox", placeholder: true },
  {
    id: "money",
    label: "Money gate",
    href: "/money",
    icon: "money",
    placeholder: true,
    badge: { count: heldCount, tone: "danger", label: "held" },
  },
  { id: "reports", label: "Reports", href: "/reports", icon: "reports", placeholder: true },
  { id: "settings", label: "Settings", href: "/settings", icon: "settings", placeholder: true },
];

/** The four tabs on a phone. Reports and Settings live in the command palette. */
export const MOBILE_NAV_IDS: readonly NavId[] = ["today", "files", "inbox", "money"];

/** Which nav entry owns this path. "/files/new" belongs to Files. */
export function activeNavId(pathname: string): NavId | null {
  if (pathname === "/") return "today";
  const match = NAV_ENTRIES.find(
    (entry) =>
      entry.href !== "/" && (pathname === entry.href || pathname.startsWith(`${entry.href}/`)),
  );
  return match?.id ?? null;
}
