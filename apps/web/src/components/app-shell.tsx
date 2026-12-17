"use client";

import { Button, Icon, MobileTabBar, type NavItem, Sidebar } from "@clearfile/ui";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { type ReactNode, useEffect, useMemo, useState } from "react";
import { isPaletteShortcut } from "../lib/command-search";
import { CURRENT_USER, TENANT } from "../lib/demo-data";
import { activeNavId, MOBILE_NAV_IDS, NAV_ENTRIES } from "../lib/navigation";
import { CommandPalette } from "./command-palette";
import { DemoButton } from "./demo-button";
import { LinkButton } from "./link-button";
import { ToastProvider } from "./toast";

const NAV_ITEMS: NavItem[] = NAV_ENTRIES.map((entry) => ({
  id: entry.id,
  label: entry.label,
  href: entry.href,
  icon: entry.icon,
  badge: entry.badge,
}));

function SearchTrigger({ onOpen }: { onOpen: () => void }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className="flex h-10 max-w-[420px] min-w-0 flex-1 items-center gap-2.5 rounded-control border border-line bg-surface px-3.5 text-left text-sm text-muted hover:bg-row-hover"
    >
      <Icon name="search" size={16} />
      <span className="flex-1 truncate">Search files, people, documents</span>
      <kbd className="rounded-md border border-line px-1.5 text-xs">⌘K</kbd>
      <span className="sr-only">Opens search. Shortcut Command K or Control K.</span>
    </button>
  );
}

/** Sidebar on wide screens, tab bar on phones, and the search palette everywhere. */
export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const activeId = activeNavId(pathname);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const mobileItems = useMemo(
    () => MOBILE_NAV_IDS.flatMap((id) => NAV_ITEMS.filter((item) => item.id === id)),
    [],
  );

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (!isPaletteShortcut(event)) return;
      event.preventDefault();
      setPaletteOpen(true);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <ToastProvider>
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-control focus:bg-surface focus:px-4 focus:py-2 focus:font-medium"
      >
        Skip to main content
      </a>
      <div className="min-h-dvh md:grid md:grid-cols-[232px_minmax(0,1fr)]">
        <aside className="sticky top-0 hidden h-dvh md:block">
          <Sidebar
            items={NAV_ITEMS}
            activeId={activeId}
            brand={{ name: "Clearfile", tenant: TENANT.name }}
            user={CURRENT_USER}
            Link={Link}
          />
        </aside>
        <div className="flex min-w-0 flex-col">
          <MobileHeader onSearch={() => setPaletteOpen(true)} />
          <div className="hidden items-center gap-4 px-8 pt-6 md:flex">
            <SearchTrigger onOpen={() => setPaletteOpen(true)} />
            <div className="flex-1" />
            <DemoButton
              size="icon"
              aria-label="Notifications, 3 unread"
              note="Notifications arrive in a later release."
            >
              <Icon name="bell" />
            </DemoButton>
            <LinkButton href="/files/new">
              <Icon name="plus" size={16} />
              New file
            </LinkButton>
          </div>
          <main
            id="main"
            tabIndex={-1}
            className="min-w-0 px-4 pt-5 pb-28 outline-none md:px-8 md:pt-6 md:pb-12"
          >
            {children}
          </main>
        </div>
      </div>
      <div className="fixed inset-x-0 bottom-0 z-30 md:hidden">
        <MobileTabBar items={mobileItems} activeId={activeId} Link={Link} />
      </div>
      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
    </ToastProvider>
  );
}

function MobileHeader({ onSearch }: { onSearch: () => void }) {
  return (
    <header className="flex items-center gap-2.5 border-b border-line bg-surface px-4 py-2.5 md:hidden">
      <span
        aria-hidden="true"
        className="flex size-8 flex-none items-center justify-center rounded-control bg-indigo-600 text-white"
      >
        <Icon name="logo" size={18} />
      </span>
      <span className="flex-1 text-base font-medium">Clearfile</span>
      <Button size="icon" aria-label="Search files and screens" onClick={onSearch}>
        <Icon name="search" />
      </Button>
      <DemoButton
        size="icon"
        aria-label="Notifications, 3 unread"
        note="Notifications arrive in a later release."
      >
        <Icon name="bell" />
      </DemoButton>
      <LinkButton href="/files/new" size="icon" aria-label="New file">
        <Icon name="plus" />
      </LinkButton>
    </header>
  );
}
