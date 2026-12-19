import type { HTMLAttributes, ReactNode, TdHTMLAttributes, ThHTMLAttributes } from "react";
import { cx } from "../cx";

export type TableProps = HTMLAttributes<HTMLTableElement> & { caption: string };

/**
 * A real table. The caption is read by screen readers and hidden on screen. On a narrow screen the
 * table scrolls sideways, so its wrapper is a named region that the keyboard can reach and scroll
 * (a scrollable area nobody can focus is an accessibility failure).
 */
export function Table({ caption, className, children, ...rest }: TableProps) {
  return (
    // biome-ignore lint/a11y/noNoninteractiveTabindex: a region that scrolls must take focus, or a keyboard user cannot scroll it (axe: scrollable-region-focusable).
    <section aria-label={caption} tabIndex={0} className="overflow-x-auto">
      <table className={cx("w-full border-collapse text-left text-sm", className)} {...rest}>
        <caption className="sr-only">{caption}</caption>
        {children}
      </table>
    </section>
  );
}

export function TableHead({ children }: { children: ReactNode }) {
  return <thead>{children}</thead>;
}

export function TableBody({ children }: { children: ReactNode }) {
  return <tbody>{children}</tbody>;
}

export function TableRow({
  className,
  ...rest
}: HTMLAttributes<HTMLTableRowElement> & { className?: string }) {
  return <tr className={cx("border-t border-line hover:bg-row-hover", className)} {...rest} />;
}

export type SortDirection = "ascending" | "descending" | "none";

export type TableHeaderCellProps = Omit<ThHTMLAttributes<HTMLTableCellElement>, "onClick"> & {
  /** When set, the header becomes a button that sorts by this column. */
  sort?: SortDirection;
  onSort?: () => void;
};

const sortMarks: Record<SortDirection, string> = { ascending: "↑", descending: "↓", none: "" };

export function TableHeaderCell({
  sort,
  onSort,
  className,
  children,
  ...rest
}: TableHeaderCellProps) {
  return (
    <th
      scope="col"
      aria-sort={sort}
      className={cx("px-5 py-3 text-xs font-medium whitespace-nowrap text-muted", className)}
      {...rest}
    >
      {sort && onSort ? (
        <button
          type="button"
          onClick={onSort}
          className="-mx-2 inline-flex min-h-9 items-center gap-1 rounded-control px-2 hover:bg-hover"
        >
          {children}
          <span aria-hidden="true" className="w-3 text-accent">
            {sortMarks[sort]}
          </span>
        </button>
      ) : (
        children
      )}
    </th>
  );
}

export function TableCell({ className, ...rest }: TdHTMLAttributes<HTMLTableCellElement>) {
  return <td className={cx("px-5 py-4 align-middle", className)} {...rest} />;
}
