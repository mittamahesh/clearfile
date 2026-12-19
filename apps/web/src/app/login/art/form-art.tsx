import { DotGrid } from "./dot-grid";

/* The artwork on the form side of the sign-in page. Decoration only, like brand-art.tsx. */

const BASE = "login-art pointer-events-none absolute select-none";

const ACCENT = "var(--color-accent)";
const LINE = "var(--color-line)";
const TINT = "var(--color-tint)";

/** Faint circle arcs in the top-right corner. */
export function FormTopArcs() {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      className={`${BASE} top-0 right-0 hidden h-[260px] w-[480px] md:block`}
      viewBox="0 0 480 260"
    >
      <circle cx="408" cy="-60" r="305" fill={TINT} fillOpacity="0.35" />
      <circle cx="373" cy="-120" r="365" fill="none" stroke={LINE} strokeWidth="1.5" />
    </svg>
  );
}

/** Faint circle arcs and a dot grid in the bottom-right corner. */
export function FormBottomArcs() {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      className={`${BASE} right-0 bottom-0 hidden h-[240px] w-[340px] md:block`}
      viewBox="0 0 340 240"
    >
      <circle cx="388" cy="438" r="368" fill={TINT} fillOpacity="0.35" />
      <circle cx="358" cy="418" r="386" fill="none" stroke={LINE} strokeWidth="1.5" />
      <DotGrid x={215} y={128} cols={5} rows={4} gap={25} fill={ACCENT} opacity={0.12} />
    </svg>
  );
}

/** A paper plane and its dashed flight path, just past the top-right of the form. */
export function PaperPlane() {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      className={`${BASE} top-[-80px] left-full hidden aspect-[250/160] w-[170px] 2xl:w-[250px] xl:block`}
      viewBox="0 0 250 160"
    >
      <defs>
        <linearGradient id="login-art-wing" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={ACCENT} stopOpacity="0.14" />
          <stop offset="1" stopColor={ACCENT} stopOpacity="0.4" />
        </linearGradient>
      </defs>
      <path
        d="M6 150C20 126 40 120 62 124S104 118 128 98 160 72 168 60"
        fill="none"
        stroke={ACCENT}
        strokeOpacity="0.28"
        strokeWidth="1.5"
        strokeDasharray="5 6"
        strokeLinecap="round"
      />
      <path d="M142 32L244 5 172 56z" fill="url(#login-art-wing)" />
      <path d="M244 5L172 56l32 22z" fill={ACCENT} fillOpacity="0.3" />
      <path d="M172 56l32 22-18 5z" fill={ACCENT} fillOpacity="0.5" />
    </svg>
  );
}
