"use client";

import { cx, Icon } from "@clearfile/ui";
import { useRouter } from "next/navigation";
import { type KeyboardEvent, useEffect, useId, useMemo, useRef, useState } from "react";
import { buildCommands, type Command, moveActive, searchCommands } from "../lib/command-search";

const KIND_LABEL: Record<Command["group"], string> = {
  "Go to": "Screen",
  Files: "File",
  People: "Person",
  Documents: "Document",
};

export type CommandPaletteProps = {
  open: boolean;
  onClose: () => void;
  /** Every file, person and document, built on the server from the shared workspace. */
  commands: Command[];
};

/** Cmd+K or Ctrl+K: jump to any screen, file, person or document. Built on a native dialog for focus and Escape. */
export function CommandPalette({ open, onClose, commands: found }: CommandPaletteProps) {
  const router = useRouter();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const listId = useId();
  const commands = useMemo(() => buildCommands(found), [found]);
  const results = useMemo(() => searchCommands(commands, query), [commands, query]);
  const activeCommand = results[active];

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      setQuery("");
      setActive(0);
      dialog.showModal();
    }
    if (!open && dialog.open) dialog.close();
  }, [open]);

  function go(index: number) {
    const target = results[index];
    if (!target) return;
    onClose();
    router.push(target.href);
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      setActive((index) => moveActive(index, event.key, results.length));
    } else if (event.key === "Enter") {
      event.preventDefault();
      go(active);
    }
  }

  return (
    <dialog
      ref={dialogRef}
      aria-label="Search files and screens"
      onClose={onClose}
      onMouseDown={(event) => {
        if (event.target === dialogRef.current) onClose();
      }}
      className="mx-auto mt-[12vh] w-[min(560px,calc(100vw-24px))] rounded-card border border-line bg-surface p-0 text-ink backdrop:bg-scrim/50"
    >
      <div className="flex items-center gap-3 border-b border-line px-4">
        <Icon name="search" size={18} className="text-muted" />
        <input
          type="text"
          role="combobox"
          aria-expanded="true"
          aria-controls={listId}
          aria-activedescendant={activeCommand ? `${listId}-${activeCommand.id}` : undefined}
          aria-label="Search files and screens"
          autoComplete="off"
          placeholder="Search files, people, documents or screens"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setActive(0);
          }}
          onKeyDown={onKeyDown}
          className="h-14 min-w-0 flex-1 bg-transparent text-[15px] outline-none placeholder:text-muted"
        />
        <kbd className="rounded-md border border-line px-1.5 text-xs text-muted">Esc</kbd>
      </div>
      {results.length > 0 ? (
        <div
          id={listId}
          role="listbox"
          aria-label="Results"
          className="max-h-[50vh] overflow-y-auto p-2"
        >
          {results.map((command, index) => (
            <div
              key={command.id}
              id={`${listId}-${command.id}`}
              role="option"
              aria-selected={index === active}
              tabIndex={-1}
              onMouseMove={() => setActive(index)}
              onMouseDown={(event) => {
                event.preventDefault();
                go(index);
              }}
              className={cx(
                "flex min-h-11 cursor-pointer items-center gap-3 rounded-control px-3 py-2",
                index === active && "bg-tint text-on-tint",
              )}
            >
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{command.label}</span>
                <span className={cx("block truncate text-xs", index !== active && "text-muted")}>
                  {command.hint}
                </span>
              </span>
              <span className={cx("text-xs", index !== active && "text-muted")}>
                {KIND_LABEL[command.group]}
              </span>
            </div>
          ))}
        </div>
      ) : (
        <p role="status" className="m-0 px-5 py-8 text-center text-sm text-muted">
          Nothing matches “{query}”. Try an address, a person's name, a document or a screen.
        </p>
      )}
      <p className="m-0 hidden border-t border-line px-4 py-2.5 text-xs text-muted md:block">
        Up and down to choose, Enter to open.
      </p>
    </dialog>
  );
}
