export type LogoProps = {
  size?: number;
  className?: string;
};

/**
 * The Clearfile mark: a letter C that holds a page. Decorative, so it is hidden from screen
 * readers; the name "Clearfile" is always written next to it. The same drawing is
 * `apps/web/src/app/icon.svg` (the tab icon). Colours are fixed: the mark does not change with
 * the theme.
 */
export function Logo({ size = 32, className }: LogoProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      aria-hidden="true"
      focusable="false"
      className={className}
    >
      <rect width="64" height="64" rx="16" fill="#4F46E5" />
      <path
        d="M45 21.4A17 17 0 1 0 45 42.6"
        fill="none"
        stroke="#fff"
        strokeWidth="6.5"
        strokeLinecap="round"
      />
      <path
        d="M29.5 24h7.5l4.5 4.5V40a2.5 2.5 0 0 1-2.5 2.5H29.5A2.5 2.5 0 0 1 27 40V26.5A2.5 2.5 0 0 1 29.5 24z"
        fill="#C7D2FE"
      />
      <path d="M37 24l4.5 4.5H37z" fill="#fff" />
    </svg>
  );
}
