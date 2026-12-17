import { cx } from "../cx";

/** A quiet placeholder block. Hidden from assistive tech. */
export function Skeleton({ className }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cx("animate-pulse rounded-control bg-line motion-reduce:animate-none", className)}
    />
  );
}

const ROW_KEYS = ["a", "b", "c", "d", "e", "f", "g", "h", "i", "j"];

export type SkeletonRowsProps = {
  rows?: number;
  /** Announced to screen readers while content loads. */
  label?: string;
};

/** Placeholder rows for a list that is still loading. */
export function SkeletonRows({ rows = 5, label = "Loading" }: SkeletonRowsProps) {
  return (
    <div role="status" aria-live="polite" className="divide-y divide-line">
      <span className="sr-only">{label}</span>
      {ROW_KEYS.slice(0, rows).map((key) => (
        <div key={key} className="flex items-center gap-4 px-5 py-4">
          <Skeleton className="h-6 w-20 rounded-pill" />
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <Skeleton className="h-4 w-32" />
            <Skeleton className="h-3.5 w-3/4" />
          </div>
          <Skeleton className="hidden h-4 w-28 sm:block" />
        </div>
      ))}
    </div>
  );
}
