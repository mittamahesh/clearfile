const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

/** "212400.18" -> "$212,400.18". String-only so no floating point is involved. */
export function formatMoney(canonical: string): string {
  const [whole = "0", cents] = canonical.split(".");
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return cents === undefined ? `$${grouped}` : `$${grouped}.${cents}`;
}

/** "2026-12-21" -> "December 21, 2026". */
export function formatDate(iso: string): string {
  const [year, month, day] = iso.split("-");
  const name = MONTHS[Number(month) - 1];
  if (!year || !name || !day) throw new Error(`Not an ISO date: ${iso}`);
  return `${name} ${Number(day)}, ${year}`;
}
