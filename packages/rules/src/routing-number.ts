export type RoutingNumberCheck =
  { valid: true } | { valid: false; reason: "not-nine-digits" | "bad-check-digit" };

const WEIGHTS = [3, 7, 1] as const;

/**
 * Checks a US bank routing number: exactly nine digits, and the weighted
 * check digit (weights 3, 7, 1 repeating) must add up to a multiple of 10.
 * A number that fails is never repaired or completed; it goes to a person.
 */
export function checkRoutingNumber(input: string): RoutingNumberCheck {
  if (!/^\d{9}$/.test(input)) {
    return { valid: false, reason: "not-nine-digits" };
  }
  let sum = 0;
  for (let i = 0; i < 9; i += 1) {
    sum += Number(input[i]) * (WEIGHTS[i % 3] as number);
  }
  return sum % 10 === 0 ? { valid: true } : { valid: false, reason: "bad-check-digit" };
}
