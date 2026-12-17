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
  /** Yellow marker for text found in a document. */
  highlight: { background: "#FDF0B8", text: "#3D3200" },
  /** Small decorative dots in activity lists. Never the only signal. */
  dot: { danger: "#D6372A", clear: "#2E9E4F", info: "#4F46E5" },
} as const;

/** The four status tones, in order of how much attention they need. */
export type StatusTone = keyof typeof colors.status;
export type CalloutTone = keyof typeof colors.callout;
