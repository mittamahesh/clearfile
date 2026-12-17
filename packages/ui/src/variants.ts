import { colors, type StatusTone } from "./tokens";

export type ButtonVariant = "primary" | "secondary" | "danger" | "ghost";
export type ButtonSize = "md" | "lg" | "icon";

const buttonBase =
  "inline-flex items-center justify-center gap-1.5 rounded-control border text-[13px] font-medium whitespace-nowrap select-none transition-colors motion-reduce:transition-none disabled:cursor-not-allowed disabled:opacity-50";

const buttonVariants: Record<ButtonVariant, string> = {
  primary: "border-indigo-600 bg-indigo-600 text-white hover:border-indigo-700 hover:bg-indigo-700",
  secondary:
    "border-line-control bg-surface text-ink hover:bg-hover aria-pressed:border-indigo-600 aria-pressed:bg-indigo-50 aria-pressed:text-indigo-800",
  danger: "border-line-control bg-surface text-held-fg hover:bg-hover",
  ghost: "border-transparent bg-transparent text-muted hover:bg-hover",
};

/** Touch targets are 44px on small screens and a calmer 36px on desktop. */
const buttonSizes: Record<ButtonSize, string> = {
  md: "min-h-11 px-3.5 md:min-h-9",
  /** Always 44px. Used on the client page, where every visitor may be on a phone. */
  lg: "min-h-11 px-[18px]",
  icon: "size-11 md:size-10",
};

/** Class names for anything that should look like a button, such as a link. */
export function buttonClasses(
  options: {
    variant?: ButtonVariant | undefined;
    size?: ButtonSize | undefined;
    className?: string | undefined;
  } = {},
): string {
  const { variant = "secondary", size = "md", className } = options;
  return [buttonBase, buttonVariants[variant], buttonSizes[size], className]
    .filter(Boolean)
    .join(" ");
}

export type ChipTone = StatusTone | "info";

const chipBase =
  "inline-flex items-center gap-1 rounded-pill px-2.5 py-0.5 text-xs font-medium whitespace-nowrap";

const chipTones: Record<ChipTone, string> = {
  clear: "bg-clear-bg text-clear-fg",
  review: "bg-review-bg text-review-fg",
  held: "bg-held-bg text-held-fg",
  waiting: "bg-waiting-bg text-waiting-fg",
  info: "bg-indigo-50 text-indigo-800",
};

export function chipClasses(tone: ChipTone, className?: string | undefined): string {
  return [chipBase, chipTones[tone], className].filter(Boolean).join(" ");
}

/** The colour pair behind a chip tone, for tests and documentation. */
export function chipColors(tone: ChipTone): { background: string; text: string } {
  return tone === "info"
    ? { background: colors.indigo50, text: colors.indigo800 }
    : colors.status[tone];
}
