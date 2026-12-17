/** Indigo design tokens. Status colors never change with the brand. */
export const colors = {
  canvas: "#F6F7FB",
  surface: "#FFFFFF",
  border: "#E3E5EF",
  ink: "#1B1D2A",
  muted: "#5A5F7D",
  indigo600: "#4F46E5",
  indigo700: "#4338CA",
  indigo50: "#EEF0FF",
  indigo800: "#3730A3",
  status: {
    clear: { background: "#E6F4EA", text: "#1E6B34" },
    review: { background: "#FFF1D6", text: "#8A5300" },
    held: { background: "#FDE8E6", text: "#A52A1F" },
    waiting: { background: "#EEF0F6", text: "#4A4F6A" },
  },
} as const;
