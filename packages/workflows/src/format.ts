import { formatMoney } from "@clearfile/rules";

/** Whole cents as "$1,234.56". Anything that is not whole cents shows as "unknown", never "$0.00". */
export function money(cents: number | null): string {
  if (cents === null) return "unknown";
  const text = formatMoney(cents);
  return text.ok ? text.value : "unknown";
}

/** "2026-12-22" as "Dec 22, 2026". Anything else is returned unchanged. */
export function shortDate(iso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  const names = [
    "Jan",
    "Feb",
    "Mar",
    "Apr",
    "May",
    "Jun",
    "Jul",
    "Aug",
    "Sep",
    "Oct",
    "Nov",
    "Dec",
  ];
  const name = match ? names[Number(match[2]) - 1] : undefined;
  return match && name ? `${name} ${Number(match[3])}, ${match[1]}` : iso;
}
