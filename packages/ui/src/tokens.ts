/** Lavender design tokens. Status colors never change with the brand. */
export const colors = {
  canvas: "#F7F5FF",
  surface: "#FFFFFF",
  border: "#E4E0F7",
  /** Stronger border for form controls and buttons (non-text contrast). */
  borderControl: "#CFC8EE",
  ink: "#1B1D2A",
  muted: "#5A5F7D",
  /**
   * Deeper lavender for links, borders, the focus ring and anything that must be seen on its own
   * (progress bars). It is separate from `fill` because a pastel fill is only about 1.5:1 against
   * white, too faint for a bar or a ring; `accent` is at least 3:1 on every surface.
   */
  accent: "#5B4BCF",
  /**
   * The Lavender family. `fill` is a soft pastel with `onFill` (dark) text on it: primary buttons,
   * the logo tile, a finished step. `tint` is the quiet wash behind the selected item, with
   * `onTint` text. `panel` is the brand panel on the sign-in page, with `onPanel` text. The same
   * pastel fill is used in both themes; only the surfaces around it flip.
   */
  fill: "#CFC9FF",
  fillHover: "#BDB5FF",
  onFill: "#2A2370",
  tint: "#EDE9FF",
  onTint: "#3B2FA0",
  panel: "#DCD7FF",
  onPanel: "#2A2370",
  /** Quiet hover and selection surfaces. */
  hover: "#F1EEFF",
  rowHover: "#FAF8FF",
  selected: "#F3F0FF",
  attention: "#FFFBF0",
  /** Empty track behind bars and the lines of a document preview. */
  track: "#E9E5F8",
  status: {
    clear: { background: "#E6F4EA", text: "#1E6B34" },
    review: { background: "#FFF1D6", text: "#8A5300" },
    held: { background: "#FDE8E6", text: "#A52A1F" },
    waiting: { background: "#EEF0F6", text: "#4A4F6A" },
  },
  /** Callout panels: a background, the text on it and a quiet border. */
  callout: {
    info: { background: "#EDE9FF", text: "#3B2FA0", border: "#DAD4FA" },
    warning: { background: "#FFF1D6", text: "#6B4000", border: "#F0D79B" },
    danger: { background: "#FDE8E6", text: "#7A1F16", border: "#F3B9B3" },
    neutral: { background: "#EEF0F6", text: "#4A4F6A", border: "#DDE0EC" },
  },
  /** White text sits on this: the count on a held item in the phone tab bar. */
  badgeDanger: "#A52A1F",
  /** The small message that confirms an action. */
  toast: { background: "#1B1D2A", text: "#FFFFFF" },
  /** The dim layer behind the search box. */
  scrim: "#0B0C18",
  /** Yellow marker for text found in a document. */
  highlight: { background: "#FDF0B8", text: "#3D3200" },
  /** Small decorative dots in activity lists. Never the only signal. */
  dot: { danger: "#D6372A", clear: "#2E9E4F", info: "#5B4FD6" },
} as const;

/** The four status tones, in order of how much attention they need. */
export type StatusTone = keyof typeof colors.status;
export type CalloutTone = keyof typeof colors.callout;

/** The same palette with every value as a plain string, so another theme can fill it in. */
export type Palette = Widen<typeof colors>;
type Widen<T> = T extends string ? string : { -readonly [K in keyof T]: Widen<T[K]> };

/**
 * The dark theme. Same names, same jobs: surfaces step up from near black, text is light, and the
 * status colours keep their meaning (green, amber, red). The pastel lavender fill and the dark
 * text on it do not change; lavender used as text, a border or a bar gets a lighter value (`accent`). theme.css
 * mirrors these values, and tokens.test.ts holds every text pair to 4.5:1 in both themes.
 */
export const darkColors: Palette = {
  canvas: "#13111F",
  surface: "#1B1830",
  border: "#2E2A4A",
  borderControl: "#403A66",
  ink: "#EEEBFF",
  muted: "#A9A4CC",
  accent: "#B7AEFF",
  fill: "#CFC9FF",
  fillHover: "#DDD8FF",
  onFill: "#241D63",
  tint: "#2B2655",
  onTint: "#DDD8FF",
  panel: "#2B2655",
  onPanel: "#EEEBFF",
  hover: "#241F40",
  rowHover: "#1F1B36",
  selected: "#262148",
  attention: "#2B2512",
  track: "#2E2A4A",
  status: {
    clear: { background: "#12301D", text: "#8FDDA6" },
    review: { background: "#3A2A08", text: "#F2C46B" },
    held: { background: "#3E1815", text: "#FF9C92" },
    waiting: { background: "#23263A", text: "#B8BDD9" },
  },
  callout: {
    info: { background: "#2B2655", text: "#DDD8FF", border: "#3F3977" },
    warning: { background: "#3A2A08", text: "#F5D38A", border: "#5E4513" },
    danger: { background: "#3E1815", text: "#FFB1A9", border: "#6B2A25" },
    neutral: { background: "#23263A", text: "#B8BDD9", border: "#363A55" },
  },
  badgeDanger: "#C6392D",
  toast: { background: "#2B2F4A", text: "#ECEEF8" },
  scrim: "#0B0C18",
  highlight: { background: "#5C4B00", text: "#FFF2B8" },
  dot: { danger: "#F26B5E", clear: "#4CC774", info: "#B7AEFF" },
};
