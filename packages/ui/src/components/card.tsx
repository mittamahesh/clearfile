import type { HTMLAttributes, ReactNode } from "react";
import { cx } from "../cx";

export type CardProps = HTMLAttributes<HTMLElement> & {
  as?: "div" | "section" | "li" | "article";
  /** Inner padding. Use "none" when the card holds full-width rows. */
  padding?: "none" | "md" | "lg";
};

const paddings = { none: "", md: "p-5", lg: "p-5 md:p-6" } as const;

export function Card({ as: Tag = "div", padding = "md", className, ...rest }: CardProps) {
  return (
    <Tag
      className={cx(
        "min-w-0 overflow-hidden rounded-card border border-line bg-surface",
        paddings[padding],
        className,
      )}
      {...rest}
    />
  );
}

export type CardHeaderProps = {
  id?: string;
  title: ReactNode;
  /** Quiet text next to the title. */
  meta?: ReactNode;
  /** Chips or buttons on the right. */
  actions?: ReactNode;
  className?: string;
};

/** A card title row. The heading is an h2 so pages keep a clean outline. */
export function CardHeader({ id, title, meta, actions, className }: CardHeaderProps) {
  return (
    <div className={cx("flex flex-wrap items-center gap-x-3 gap-y-2 px-5 py-4", className)}>
      <h2 id={id} className="m-0 text-base font-medium">
        {title}
      </h2>
      {meta ? <span className="text-[13px] text-muted">{meta}</span> : null}
      <div className="flex-1" />
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}
