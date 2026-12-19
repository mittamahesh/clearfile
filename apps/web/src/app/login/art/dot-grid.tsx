type DotGridProps = {
  x: number;
  y: number;
  cols: number;
  rows: number;
  gap: number;
  radius?: number;
  /** A colour token written as a CSS variable, such as `var(--color-accent)`. */
  fill: string;
  opacity: number;
};

/** A regular grid of small dots. Part of the sign-in artwork, so it is only ever drawn inside an aria-hidden svg. */
export function DotGrid({ x, y, cols, rows, gap, radius = 2.2, fill, opacity }: DotGridProps) {
  const dots: Array<{ key: string; cx: number; cy: number }> = [];
  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      dots.push({ key: `${col}-${row}`, cx: x + col * gap, cy: y + row * gap });
    }
  }
  return (
    <g fill={fill} fillOpacity={opacity}>
      {dots.map((dot) => (
        <circle key={dot.key} cx={dot.cx} cy={dot.cy} r={radius} />
      ))}
    </g>
  );
}
