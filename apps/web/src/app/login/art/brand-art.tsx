import { DotGrid } from "./dot-grid";

/*
 * The artwork on the brand side of the sign-in page. It is decoration only: every svg is
 * aria-hidden, cannot take focus, ignores the pointer and says nothing the page does not say in
 * words. Every colour is a theme token (a CSS variable), so the same drawing follows the light and
 * the dark theme; `.login-art` in globals.css turns it down a little in the dark theme.
 */

const BASE = "login-art pointer-events-none absolute select-none";

const ACCENT = "var(--color-accent)";
const SURFACE = "var(--color-surface)";

/** Big soft circles and dot grids behind everything. It is the full height of the panel. */
export function BrandBackdrop() {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      className={`${BASE} inset-0 hidden h-full w-full md:block`}
      viewBox="0 0 695 952"
      preserveAspectRatio="xMidYMid slice"
    >
      <circle cx="40" cy="-90" r="390" fill={ACCENT} fillOpacity="0.09" />
      <circle cx="40" cy="-90" r="390" fill="none" stroke={SURFACE} strokeOpacity="0.35" />
      <circle cx="520" cy="1268" r="558" fill={SURFACE} fillOpacity="0.14" />
      <circle cx="520" cy="1268" r="558" fill="none" stroke={SURFACE} strokeOpacity="0.4" />
      <circle cx="420" cy="1055" r="270" fill={ACCENT} fillOpacity="0.12" />
      <DotGrid x={28} y={35} cols={6} rows={5} gap={23} fill={SURFACE} opacity={0.55} />
      <DotGrid x={560} y={120} cols={4} rows={3} gap={23} fill={ACCENT} opacity={0.08} />
      <DotGrid x={40} y={780} cols={4} rows={3} gap={23} fill={ACCENT} opacity={0.08} />
    </svg>
  );
}

/** Two tilted pages, a check badge, a folder and a few sweeping lines. Wide screens only. */
export function BrandIllustration() {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      className={`${BASE} top-1/2 right-0 hidden aspect-[530/520] w-[76%] -translate-y-[54%] overflow-visible xl:block`}
      viewBox="170 190 530 520"
    >
      <defs>
        <linearGradient id="login-art-page" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={SURFACE} stopOpacity="0.82" />
          <stop offset="1" stopColor={SURFACE} stopOpacity="0.4" />
        </linearGradient>
        <linearGradient id="login-art-folder" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={SURFACE} stopOpacity="0.55" />
          <stop offset="1" stopColor={ACCENT} stopOpacity="0.3" />
        </linearGradient>
        <radialGradient id="login-art-glow">
          <stop offset="0" stopColor={SURFACE} stopOpacity="0.5" />
          <stop offset="1" stopColor={SURFACE} stopOpacity="0" />
        </radialGradient>
        <filter id="login-art-soften" x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation="9" />
        </filter>
      </defs>

      <g fill="none" stroke={SURFACE} strokeOpacity="0.75" strokeWidth="1.2">
        <path d="M178 716C300 650 440 570 540 490S650 380 690 330" />
        <path d="M188 348C230 280 330 236 428 250" strokeOpacity="0.55" />
        <path d="M598 316C650 305 700 335 688 372" strokeOpacity="0.55" />
      </g>

      <circle cx="545" cy="520" r="150" fill="url(#login-art-glow)" />

      <ellipse
        cx="530"
        cy="415"
        rx="100"
        ry="26"
        fill={ACCENT}
        fillOpacity="0.14"
        filter="url(#login-art-soften)"
      />
      <ellipse
        cx="560"
        cy="682"
        rx="92"
        ry="16"
        fill={ACCENT}
        fillOpacity="0.2"
        filter="url(#login-art-soften)"
      />

      {/* The smaller page, tipped back to the left. */}
      <g transform="translate(323 356) rotate(-21)">
        <rect
          x="-52"
          y="-60"
          width="104"
          height="120"
          rx="9"
          fill="url(#login-art-page)"
          stroke={SURFACE}
          strokeOpacity="0.8"
        />
        <g fill={ACCENT} fillOpacity="0.5">
          <rect x="-34" y="-38" width="58" height="8" rx="4" />
          <rect x="-34" y="-20" width="68" height="8" rx="4" />
          <rect x="-34" y="-2" width="60" height="8" rx="4" />
          <rect x="-34" y="16" width="52" height="8" rx="4" />
        </g>
      </g>

      {/* The larger page, with its lines of text. */}
      <g transform="translate(521 320) rotate(8)">
        <rect
          x="-84"
          y="-100"
          width="168"
          height="200"
          rx="15"
          fill="url(#login-art-page)"
          stroke={SURFACE}
          strokeOpacity="0.85"
        />
        <g fill={ACCENT} fillOpacity="0.5">
          <rect x="-62" y="-76" width="112" height="10" rx="5" />
          <rect x="-62" y="-52" width="108" height="10" rx="5" />
          <rect x="-62" y="-28" width="104" height="10" rx="5" />
          <rect x="-62" y="-4" width="74" height="10" rx="5" />
          <rect x="-62" y="20" width="50" height="10" rx="5" />
        </g>
      </g>

      {/* The check badge on the corner of the larger page. */}
      <circle
        cx="580"
        cy="385"
        r="38"
        fill={ACCENT}
        fillOpacity="0.28"
        filter="url(#login-art-soften)"
      />
      <circle cx="580" cy="385" r="36" fill={ACCENT} fillOpacity="0.62" />
      <path
        d="M563 386l12 12 24-26"
        fill="none"
        stroke={SURFACE}
        strokeWidth="7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {/* The folder: its back (whose right edge shows as the side), a page peeking out, the front. */}
      <g>
        <path
          d="M508 511l156 35a9 9 0 0 1 7 11l-18 106a10 10 0 0 1-12 9L462 634z"
          fill={ACCENT}
          fillOpacity="0.34"
        />
        <path d="M545 519l89 21-4 19-89-21z" fill={SURFACE} fillOpacity="0.62" />
        <path
          d="M470 537l160 36a10 10 0 0 1 7 11l-9 84a8 8 0 0 1-10 7l-148-34a10 10 0 0 1-8-10l1-84a8 8 0 0 1 7-10z"
          fill="url(#login-art-folder)"
          stroke={SURFACE}
          strokeOpacity="0.6"
        />
      </g>
    </svg>
  );
}
