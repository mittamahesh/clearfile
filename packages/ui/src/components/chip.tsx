import type { ReactNode } from "react";
import { type ChipTone, chipClasses } from "../variants";

export type ChipProps = {
  tone?: ChipTone;
  children: ReactNode;
  className?: string | undefined;
};

/** A small pill. The text always says what the colour means. */
export function Chip({ tone = "waiting", children, className }: ChipProps) {
  return <span className={chipClasses(tone, className)}>{children}</span>;
}

export type StatusChipProps = Omit<ChipProps, "tone"> & {
  tone: "clear" | "review" | "held" | "waiting";
};

/** The four status chips. Their colours never change with the brand. */
export function StatusChip({ tone, children, className }: StatusChipProps) {
  return (
    <Chip tone={tone} className={className}>
      {children}
    </Chip>
  );
}
