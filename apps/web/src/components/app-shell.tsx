"use client";

import { Button, Icon, Logo, MobileTabBar, type NavItem, Sidebar } from "@clearfile/ui";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { type ReactNode, useEffect, useMemo, useState } from "react";
import type { Command } from "../lib/command-search";
import { isPaletteShortcut } from "../lib/command-search";
import { activeNavId, MOBILE_NAV_IDS, type NavCounts, navEntries } from "../lib/navigation";
import type { Theme } from "../lib/theme";
import type { StaffRole } from "../lib/workspace/act-as";
import { ActAsSwitcher } from "./act-as";
import { CommandPalette } from "./command-palette";
import { LinkButton } from "./link-button";
import { SignedInPanel } from "./sign-out";
import { ThemeMenu } from "./theme-menu";
import { ToastProvider } from "./toast";

export type ShellProps = {
  children: ReactNode;
  tenant: string;
  /** The person this browser is acting as. */
  actor: { name: string; role: StaffRole; label: string };
  /** True when sign-in is on: the Act as switcher gives way to the person's name and Sign out. */
  signedIn: boolean;
  /** The colour theme this browser chose. */
  theme: Theme;
  counts: NavCounts;
  /** Every file, person and document the search can open (see lib/workspace/nav-model.ts). */
  commands: Command[];
};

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
export function AppShell({
  children,
  tenant,
  actor,
  signedIn,
  theme,
  counts,
  commands,
}: ShellProps) {
  const pathname = usePathname();
  const activeId = activeNavId(pathname);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const items: NavItem[] = useMemo(() => navEntries(counts), [counts]);
  const mobileItems = useMemo(
    () => MOBILE_NAV_IDS.flatMap((id) => items.filter((item) => item.id === id)),
    [items],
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
        <aside className="sticky top-0 hidden h-dvh flex-col md:flex">
          <div className="min-h-0 flex-1">
            <Sidebar
              items={items}
              activeId={activeId}
              brand={{ name: "Clearfile", tenant }}
              user={{ name: actor.name, role: actor.label }}
              Link={Link}
            />
          </div>
          {signedIn ? (
            <SignedInPanel
              name={actor.name}
              label={actor.label}
              showWho={false}
              className="border-r border-line bg-surface px-3.5 pt-1 pb-5"
            />
          ) : (
            <ActAsSwitcher
              role={actor.role}
              className="border-r border-line bg-surface px-3.5 pt-1 pb-5"
            />
          )}
        </aside>
        <div className="flex min-w-0 flex-col">
          <MobileHeader
            onSearch={() => setPaletteOpen(true)}
            actor={actor}
            signedIn={signedIn}
            theme={theme}
          />
          <div className="hidden items-center gap-4 px-8 pt-6 md:flex">
            <SearchTrigger onOpen={() => setPaletteOpen(true)} />
            <div className="flex-1" />
            <ThemeMenu theme={theme} />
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
      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        commands={commands}
      />
    </ToastProvider>
  );
}

function MobileHeader({
  onSearch,
  actor,
  signedIn,
  theme,
}: {
  onSearch: () => void;
  actor: ShellProps["actor"];
  signedIn: boolean;
  theme: Theme;
}) {
  return (
    <header className="flex items-center gap-2.5 border-b border-line bg-surface px-4 py-2.5 md:hidden">
      <Logo size={32} className="flex-none" />
      <span className="flex-1 text-base font-medium">Clearfile</span>
      <Button size="icon" aria-label="Search files and screens" onClick={onSearch}>
        <Icon name="search" />
      </Button>
      <ThemeMenu theme={theme} />
      <details className="relative">
        <summary
          aria-label={
            signedIn
              ? `Signed in as ${actor.name}, ${actor.label}. Sign out`
              : `Acting as ${actor.name}, ${actor.label}. Change who you act as`
          }
          className="flex size-11 cursor-pointer list-none items-center justify-center rounded-control border border-line-control bg-surface text-[13px] font-medium"
        >
          {actor.label.slice(0, 1)}
        </summary>
        <div className="absolute right-0 z-40 mt-2 w-64 rounded-card border border-line bg-surface p-3 shadow-lg">
          {signedIn ? (
            <SignedInPanel name={actor.name} label={actor.label} />
          ) : (
            <>
              <p className="m-0 mb-2 text-xs text-muted">
                You are {actor.name}. Pick a role to see what it can and cannot do.
              </p>
              <ActAsSwitcher role={actor.role} />
            </>
          )}
        </div>
      </details>
      <LinkButton href="/files/new" size="icon" aria-label="New file">
        <Icon name="plus" />
      </LinkButton>
    </header>
  );
}
