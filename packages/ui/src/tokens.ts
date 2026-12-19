/** Indigo design tokens. Status colors never change with the brand. */
export const colors = {
  canvas: "#F6F7FB",
  surface: "#FFFFFF",
  border: "#E3E5EF",
  /** Stronger border for form controls and buttons (non-text contrast). */
  borderControl: "#D5D8E8",
  ink: "#1B1D2A",
  muted: "#5A5F7D",
  indigo600: "#4F46E5",
  indigo700: "#4338CA",
  indigo50: "#EEF0FF",
  indigo800: "#3730A3",
  /** Indigo for text, borders and the focus ring (the fills above stay the same in both themes). */
  accent: "#4F46E5",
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
  hover: "#F3F4FA",
  rowHover: "#FAFAFE",
  selected: "#F5F6FF",
  attention: "#FFFBF0",
  /** Empty track behind bars and the lines of a document preview. */
  track: "#E9EAF2",
  status: {
    clear: { background: "#E6F4EA", text: "#1E6B34" },
    review: { background: "#FFF1D6", text: "#8A5300" },
    held: { background: "#FDE8E6", text: "#A52A1F" },
    waiting: { background: "#EEF0F6", text: "#4A4F6A" },
  },
  /** Callout panels: a background, the text on it and a quiet border. */
  callout: {
    info: { background: "#EEF0FF", text: "#3730A3", border: "#D7DBFA" },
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
  dot: { danger: "#D6372A", clear: "#2E9E4F", info: "#4F46E5" },
} as const;

/** The four status tones, in order of how much attention they need. */
export type StatusTone = keyof typeof colors.status;
export type CalloutTone = keyof typeof colors.callout;

/** The same palette with every value as a plain string, so another theme can fill it in. */
export type Palette = Widen<typeof colors>;
type Widen<T> = T extends string ? string : { -readonly [K in keyof T]: Widen<T[K]> };

/**
 * The dark theme. Same names, same jobs: surfaces step up from near black, text is light, and the
 * status colours keep their meaning (green, amber, red). Indigo fills and the white text on them
 * do not change; indigo used as text or a border gets a lighter value (`accent`). theme.css
 * mirrors these values, and tokens.test.ts holds every text pair to 4.5:1 in both themes.
 */
export const darkColors: Palette = {
  canvas: "#0E1020",
  surface: "#161829",
  border: "#2A2D45",
  borderControl: "#3B3F5E",
  ink: "#ECEEF8",
  muted: "#A6ABCB",
  indigo600: "#4F46E5",
  indigo700: "#4338CA",
  indigo50: "#23264F",
  indigo800: "#CBCEFF",
  accent: "#9A95FF",
  fill: "#CFC9FF",
  fillHover: "#DDD8FF",
  onFill: "#241D63",
  tint: "#2B2655",
  onTint: "#DDD8FF",
  panel: "#2B2655",
  onPanel: "#EEEBFF",
  hover: "#20233A",
  rowHover: "#1B1E32",
  selected: "#212449",
  attention: "#2B2512",
  track: "#2A2D45",
  status: {
    clear: { background: "#12301D", text: "#8FDDA6" },
    review: { background: "#3A2A08", text: "#F2C46B" },
    held: { background: "#3E1815", text: "#FF9C92" },
    waiting: { background: "#23263A", text: "#B8BDD9" },
  },
  callout: {
    info: { background: "#23264F", text: "#CBCEFF", border: "#3B3F7E" },
    warning: { background: "#3A2A08", text: "#F5D38A", border: "#5E4513" },
    danger: { background: "#3E1815", text: "#FFB1A9", border: "#6B2A25" },
    neutral: { background: "#23263A", text: "#B8BDD9", border: "#363A55" },
  },
  badgeDanger: "#C6392D",
  toast: { background: "#2B2F4A", text: "#ECEEF8" },
  scrim: "#0B0C18",
  highlight: { background: "#5C4B00", text: "#FFF2B8" },
  dot: { danger: "#F26B5E", clear: "#4CC774", info: "#8F89FF" },
};
