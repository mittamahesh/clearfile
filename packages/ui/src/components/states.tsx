import type { ReactNode } from "react";
import { cx } from "../cx";
import type { IconName } from "../icons";
import { Icon } from "./icon";

type StateProps = {
  title: string;
  children?: ReactNode;
  action?: ReactNode;
  className?: string;
};

function StateBlock({
  icon,
  tone,
  title,
  children,
  action,
  className,
  role,
}: StateProps & { icon: IconName; tone: string; role?: "alert" }) {
  return (
    <div
      role={role}
      className={cx("flex flex-col items-center gap-3 px-6 py-12 text-center", className)}
    >
      <span
        className={cx("inline-flex size-11 items-center justify-center rounded-full", tone)}
        aria-hidden="true"
      >
        <Icon name={icon} size={20} />
      </span>
      <div className="max-w-sm">
        <p className="m-0 text-base font-medium">{title}</p>
        {children ? <p className="m-0 mt-1 text-sm text-muted">{children}</p> : null}
      </div>
      {action}
    </div>
  );
}

/** Shown when a list has nothing in it. Says what is true and what to do next. */
export function EmptyState({ icon = "check", ...rest }: StateProps & { icon?: IconName }) {
  return <StateBlock icon={icon} tone="bg-clear-bg text-clear-fg" {...rest} />;
}

/** Shown when a list could not load. Offers a way to try again. */
export function ErrorState(props: StateProps) {
  return <StateBlock icon="alert" tone="bg-held-bg text-held-fg" role="alert" {...props} />;
}
