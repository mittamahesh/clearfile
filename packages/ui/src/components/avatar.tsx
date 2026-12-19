import { cx } from "../cx";
import { initials } from "../initials";

export type AvatarProps = {
  name: string;
  size?: "sm" | "md" | "lg";
  className?: string;
};

const sizes = {
  sm: "size-6 text-[10px]",
  md: "size-8 text-xs",
  lg: "size-12 text-sm",
} as const;

/** Initials in a soft circle. The name is announced by the text next to it. */
export function Avatar({ name, size = "md", className }: AvatarProps) {
  return (
    <span
      aria-hidden="true"
      className={cx(
        "inline-flex flex-none items-center justify-center rounded-full bg-tint font-medium text-on-tint",
        sizes[size],
        className,
      )}
    >
      {initials(name)}
    </span>
  );
}
