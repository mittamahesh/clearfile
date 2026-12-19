import { cx } from "../cx";
import { Icon } from "./icon";
import type { LinkComponent, NavItem } from "./sidebar";

export type MobileTabBarProps = {
  items: readonly NavItem[];
  activeId: string | null;
  Link?: LinkComponent;
  className?: string;
};

const DefaultLink: LinkComponent = (props) => <a {...props} />;

const badgeTones = { info: "bg-indigo-600 text-white", danger: "bg-badge-danger text-white" };

/** Bottom tab bar for phones. Every tab is at least 48px tall. */
export function MobileTabBar({
  items,
  activeId,
  Link = DefaultLink,
  className,
}: MobileTabBarProps) {
  return (
    <nav
      aria-label="Main"
      className={cx("flex gap-1 border-t border-line bg-surface px-2 pt-2 pb-4", className)}
    >
      {items.map((item) => {
        const active = item.id === activeId;
        return (
          <Link
            key={item.id}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={cx(
              "flex min-h-12 flex-1 flex-col items-center justify-center gap-0.5 rounded-[12px] text-xs font-medium",
              active ? "bg-indigo-50 text-indigo-800" : "text-waiting-fg",
            )}
          >
            <span className="relative flex">
              <Icon name={item.icon} size={22} />
              {item.badge ? (
                <span
                  className={cx(
                    "absolute -top-1.5 -right-3 box-border h-4 min-w-4 rounded-pill px-1 text-center text-[11px] leading-4",
                    badgeTones[item.badge.tone],
                  )}
                >
                  {item.badge.count}
                  <span className="sr-only"> {item.badge.label}</span>
                </span>
              ) : null}
            </span>
            <span>{item.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
