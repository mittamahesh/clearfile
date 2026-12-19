export type LogoProps = {
  size?: number;
  className?: string;
};

/**
 * The Clearfile mark: a letter C that holds a page. Decorative, so it is hidden from screen
 * readers; the name "Clearfile" is always written next to it. The same drawing is
 * `apps/web/src/app/icon.svg` (the tab icon); `apps/web/scripts/make-icons.mjs` draws the PNG and
 * ICO from it. Colours are fixed lavender tones: the mark does not change with the theme. A pale
 * lavender tile (#CFC9FF) with a thin #B4ABF5 edge so it holds up on white, a deep indigo C
 * (#2A2370), and a mid indigo page (#5B4FD6) whose folded corner is a lighter #A59CF0.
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
      <rect width="64" height="64" rx="16" fill="#CFC9FF" />
      <rect x=".5" y=".5" width="63" height="63" rx="15.5" fill="none" stroke="#B4ABF5" />
      <path
        d="M45 21.4A17 17 0 1 0 45 42.6"
        fill="none"
        stroke="#2A2370"
        strokeWidth="6.5"
        strokeLinecap="round"
      />
      <path
        d="M29.5 24h7.5l4.5 4.5V40a2.5 2.5 0 0 1-2.5 2.5H29.5A2.5 2.5 0 0 1 27 40V26.5A2.5 2.5 0 0 1 29.5 24z"
        fill="#5B4FD6"
      />
      <path d="M37 24l4.5 4.5H37z" fill="#A59CF0" />
    </svg>
  );
}
