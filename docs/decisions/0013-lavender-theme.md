# 0013: The Lavender theme

Status: accepted

The app's colour was Indigo: saturated indigo buttons with white text. It is now Lavender, in light and dark: pale lavender surfaces, soft pastel buttons with dark text on them, and a deeper lavender for links and focus. The tokens are in `packages/ui/src/tokens.ts` (`colors` is light, `darkColors` is dark) and mirrored in `packages/ui/src/theme.css`; `theme.test.ts` fails if they drift.

## Decisions

- **Soft pastel fills with dark text.** `fill` (`#CFC9FF`) with `onFill` text is the primary button, a finished step and the phone tab-bar count; `tint` with `onTint` is the quiet wash behind the selected item, the avatar and the "info" chip. Dark text on a light pastel is easy to read (`tokens.test.ts` holds it above 4.5:1) and keeps the screens calm, where white on saturated indigo was loud. The same pastel fill is used in both themes, so a button looks the same on a white page and on a near-black one; only the surfaces around it flip.
- **The accent is separate from the fill.** A pastel fill is only about 1.5:1 against white, far under the 3:1 that something must have to be seen on its own. So anything that has to be seen without text (a progress bar, the ring around a finished step, a focus ring, a selected border) uses `accent`, a deeper lavender in light and a lighter one in dark, held to 3:1 on the canvas, the surface and the bar track, and to 4.5:1 where it is text (links). The fill is for things that carry their own dark text.
- **Status colours never change with the theme.** Clear (green), review (amber), held (red) and waiting (grey) keep their meaning in every colour scheme, and a person never has to learn that "red" has moved. Only their light and dark values differ, as before. The warning and danger callouts, the highlight marker, the danger badge and the dots are the same.
- **No old Indigo names.** The `indigo-50/600/700/800` tokens are removed from tokens, the stylesheet and the tests, so nothing can quietly bring a saturated indigo back. Tailwind's default palette stays switched off.
- **Browser chrome follows.** `viewport.themeColor` is the light canvas and the dark canvas, chosen by the device's colour scheme.

## One adjustment

The light accent was specified as `#5B4FD6`. On the brand panel (`#DCD7FF`) it reached 4.30:1, under the 4.5:1 that text on the panel must have, so it is `#5B4BCF` (4.54:1). The soft look is unchanged.
