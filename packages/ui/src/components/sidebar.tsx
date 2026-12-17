import type { ComponentType, ReactNode } from "react";
import { cx } from "../cx";
import type { IconName } from "../icons";
import { Avatar } from "./avatar";
import { Icon } from "./icon";

export type NavBadge = {
  count: number;
  /** "danger" is for money that is held. Everything else is "info". */
  tone: "info" | "danger";
  /** Read aloud after the count, such as "need you". */
  label: string;
};

export type NavItem = {
  id: string;
  label: string;
  href: string;
  icon: IconName;
  badge?: NavBadge | undefined;
};

/** Anything that renders a link: a plain "a" or the router's Link. */
export type LinkComponent = ComponentType<{
  href: string;
  className?: string;
  "aria-current"?: "page" | undefined;
  children?: ReactNode;
}>;

const DefaultLink: LinkComponent = (props) => <a {...props} />;

export type SidebarProps = {
  items: readonly NavItem[];
  activeId: string | null;
  brand: { name: string; tenant: string };
  user: { name: string; role: string };
  Link?: LinkComponent;
  className?: string;
};

export function SidebarBrand({ name, tenant }: { name: string; tenant: string }) {
  return (
    <div className="flex items-center gap-2.5 px-1.5">
      <span
        aria-hidden="true"
        className="flex size-8 flex-none items-center justify-center rounded-control bg-indigo-600 text-white"
      >
        <Icon name="logo" size={18} />
      </span>
      <div>
        <div className="text-[15px] leading-tight font-medium">{name}</div>
        <div className="text-xs leading-tight text-muted">{tenant}</div>
      </div>
    </div>
  );
}

const badgeTones = { info: "bg-indigo-50 text-indigo-800", danger: "bg-held-bg text-held-fg" };

/** The desktop navigation rail. Hidden below the md breakpoint by the shell. */
export function Sidebar({
  items,
  activeId,
  brand,
  user,
  Link = DefaultLink,
  className,
}: SidebarProps) {
  return (
    <div
      className={cx(
        "flex h-full flex-col gap-6 border-r border-line bg-surface px-3.5 py-5",
        className,
      )}
    >
      <SidebarBrand name={brand.name} tenant={brand.tenant} />
      <nav aria-label="Main" className="flex flex-col gap-0.5">
        {items.map((item) => {
          const active = item.id === activeId;
          return (
            <Link
              key={item.id}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={cx(
                "flex min-h-10 items-center gap-2.5 rounded-control px-3 py-2 text-sm font-medium",
                active ? "bg-indigo-50 text-indigo-800" : "text-waiting-fg hover:bg-hover",
              )}
            >
              <Icon name={item.icon} />
              <span className="flex-1">{item.label}</span>
              {item.badge ? (
                <span
                  className={cx("rounded-pill px-2 py-px text-xs", badgeTones[item.badge.tone])}
                >
                  {item.badge.count}
                  <span className="sr-only"> {item.badge.label}</span>
                </span>
              ) : null}
            </Link>
          );
        })}
      </nav>
      <div className="flex-1" />
      <div className="flex items-center gap-2.5 border-t border-line px-1.5 pt-3">
        <Avatar name={user.name} />
        <div>
          <div className="text-[13px] leading-snug font-medium">{user.name}</div>
          <div className="text-xs leading-snug text-muted">{user.role}</div>
        </div>
      </div>
    </div>
  );
}
