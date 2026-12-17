import type { ReactNode } from "react";
import { cx } from "../cx";
import type { CalloutTone } from "../tokens";
import { Icon } from "./icon";

const tones: Record<CalloutTone, string> = {
  info: "border-info-line bg-info-bg text-info-fg",
  warning: "border-warning-line bg-warning-bg text-warning-fg",
  danger: "border-danger-line bg-danger-bg text-danger-fg",
  neutral: "border-neutral-line bg-neutral-bg text-neutral-fg",
};

export type CalloutProps = {
  tone?: CalloutTone;
  title?: string;
  children: ReactNode;
  /** Use "alert" only for something that appears after a person acts. */
  role?: "alert" | "status";
  className?: string;
};

export function Callout({ tone = "neutral", title, children, role, className }: CalloutProps) {
  return (
    <div
      role={role}
      className={cx(
        "flex gap-3 rounded-control border px-3.5 py-3 text-[13px]",
        tones[tone],
        className,
      )}
    >
      {tone === "danger" || tone === "warning" ? (
        <Icon name="alert" size={16} className="mt-0.5 flex-none" />
      ) : null}
      <div className="min-w-0">
        {title ? <p className="m-0 font-medium">{title}</p> : null}
        <div className={title ? "mt-0.5" : undefined}>{children}</div>
      </div>
    </div>
  );
}
