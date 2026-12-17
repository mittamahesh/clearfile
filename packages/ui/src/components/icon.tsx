import { type IconName, iconPaths } from "../icons";

export type IconProps = {
  name: IconName;
  size?: number;
  className?: string;
};

/** Decorative icon. Always pair it with text or an aria-label on its control. */
export function Icon({ name, size = 18, className }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      className={className}
    >
      <path d={iconPaths[name]} />
    </svg>
  );
}
