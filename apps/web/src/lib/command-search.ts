import type { DemoFile } from "./demo-data";
import { NAV_ENTRIES } from "./navigation";

export type Command = {
  id: string;
  group: "Go to" | "Files";
  label: string;
  hint: string;
  href: string;
  /** Extra words that should find this command. */
  keywords: string;
};

/** Everything the palette can jump to: the main screens, new file, and every file. */
export function buildCommands(files: readonly DemoFile[]): Command[] {
  const screens: Command[] = NAV_ENTRIES.map((entry) => ({
    id: `screen-${entry.id}`,
    group: "Go to",
    label: entry.label,
    hint: entry.placeholder ? "Coming soon" : "Screen",
    href: entry.href,
    keywords: entry.id,
  }));
  const intake: Command = {
    id: "screen-new-file",
    group: "Go to",
    label: "New file",
    hint: "Start from a contract",
    href: "/files/new",
    keywords: "intake create start contract upload",
  };
  const fileCommands: Command[] = files.map((file) => ({
    id: `file-${file.id}`,
    group: "Files",
    label: file.address,
    hint: `${file.buyer} · ${file.status.label}`,
    href: `/files/${file.id}`,
    keywords: `${file.buyer} ${file.seller} ${file.lender}`,
  }));
  return [...screens, intake, ...fileCommands];
}

function score(command: Command, words: string[]): number {
  const label = command.label.toLowerCase();
  const rest = `${command.hint} ${command.keywords}`.toLowerCase();
  let total = 0;
  for (const word of words) {
    if (label.startsWith(word)) total += 3;
    else if (label.split(/\s+/).some((part) => part.startsWith(word))) total += 2;
    else if (label.includes(word) || rest.includes(word)) total += 1;
    else return 0;
  }
  return total;
}

/** Commands that match every word, best matches first. Empty query returns the first few. */
export function searchCommands(commands: readonly Command[], query: string, limit = 8): Command[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return commands.slice(0, limit);
  return commands
    .map((command, index) => ({ command, index, points: score(command, words) }))
    .filter((entry) => entry.points > 0)
    .sort((a, b) => b.points - a.points || a.index - b.index)
    .slice(0, limit)
    .map((entry) => entry.command);
}

/** Wrap-around movement through the results list. */
export function moveActive(index: number, key: string, count: number): number {
  if (count <= 0) return 0;
  if (key === "ArrowDown") return (index + 1) % count;
  if (key === "ArrowUp") return (index - 1 + count) % count;
  return index;
}

/** True when the key press should open the palette: Cmd+K or Ctrl+K. */
export function isPaletteShortcut(event: {
  key: string;
  metaKey: boolean;
  ctrlKey: boolean;
}): boolean {
  return event.key.toLowerCase() === "k" && (event.metaKey || event.ctrlKey);
}
