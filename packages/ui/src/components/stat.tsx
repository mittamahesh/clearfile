import type { HTMLAttributes, ReactNode } from "react";
import { cx } from "../cx";

export type StatProps = {
  label: string;
  value: ReactNode;
  hint?: string;
};

/** One headline number. Place inside a StatGroup. */
export function Stat({ label, value, hint }: StatProps) {
  return (
    <div className="min-w-0 rounded-card border border-line bg-surface px-3.5 py-3 md:px-5 md:py-4">
      <dt className="text-xs text-muted md:text-[13px]">{label}</dt>
      <dd className="m-0 text-2xl leading-[1.3] font-medium md:text-[28px]">{value}</dd>
      {hint ? <dd className="m-0 hidden text-xs text-muted md:block">{hint}</dd> : null}
    </div>
  );
}

export function StatGroup({ className, ...rest }: HTMLAttributes<HTMLDListElement>) {
  return (
    <dl className={cx("m-0 grid grid-cols-2 gap-3 md:gap-4 lg:grid-cols-4", className)} {...rest} />
  );
}
