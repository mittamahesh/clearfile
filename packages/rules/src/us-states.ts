/** The 50 states and the District of Columbia, as two-letter codes with their names. */
export const US_STATES = [
  ["AL", "Alabama"],
  ["AK", "Alaska"],
  ["AZ", "Arizona"],
  ["AR", "Arkansas"],
  ["CA", "California"],
  ["CO", "Colorado"],
  ["CT", "Connecticut"],
  ["DE", "Delaware"],
  ["DC", "District of Columbia"],
  ["FL", "Florida"],
  ["GA", "Georgia"],
  ["HI", "Hawaii"],
  ["ID", "Idaho"],
  ["IL", "Illinois"],
  ["IN", "Indiana"],
  ["IA", "Iowa"],
  ["KS", "Kansas"],
  ["KY", "Kentucky"],
  ["LA", "Louisiana"],
  ["ME", "Maine"],
  ["MD", "Maryland"],
  ["MA", "Massachusetts"],
  ["MI", "Michigan"],
  ["MN", "Minnesota"],
  ["MS", "Mississippi"],
  ["MO", "Missouri"],
  ["MT", "Montana"],
  ["NE", "Nebraska"],
  ["NV", "Nevada"],
  ["NH", "New Hampshire"],
  ["NJ", "New Jersey"],
  ["NM", "New Mexico"],
  ["NY", "New York"],
  ["NC", "North Carolina"],
  ["ND", "North Dakota"],
  ["OH", "Ohio"],
  ["OK", "Oklahoma"],
  ["OR", "Oregon"],
  ["PA", "Pennsylvania"],
  ["RI", "Rhode Island"],
  ["SC", "South Carolina"],
  ["SD", "South Dakota"],
  ["TN", "Tennessee"],
  ["TX", "Texas"],
  ["UT", "Utah"],
  ["VT", "Vermont"],
  ["VA", "Virginia"],
  ["WA", "Washington"],
  ["WV", "West Virginia"],
  ["WI", "Wisconsin"],
  ["WY", "Wyoming"],
] as const;

export type UsStateCode = (typeof US_STATES)[number][0];

/**
 * The office's home state: where a new file is placed only when its state cannot be read from an
 * address. There is no office setting for it yet. Whenever it is used in place of a reading, the
 * file says so and asks a person to confirm it.
 */
export const OFFICE_HOME_STATE: UsStateCode = "TX";

const NAMES: ReadonlyMap<string, string> = new Map(US_STATES);

/** True only for an upper-case two-letter code of a state or DC. "wa" and "ZZ" are not codes. */
export const isUsStateCode = (code: string): code is UsStateCode => NAMES.has(code);

/** The name of a state code, or null when it is not one. */
export const stateName = (code: string): string | null => NAMES.get(code) ?? null;

/**
 * Cleans what a person typed into a state code: spaces dropped, upper case. Null when it is not
 * a state or DC. Nothing is guessed from a name or a near miss.
 */
export function parseStateCode(raw: string): UsStateCode | null {
  const code = raw.trim().toUpperCase();
  return isUsStateCode(code) ? code : null;
}

// ", WA 98501", ", WA 98501-1234" or a closing ", WA". The code must be upper case so that an
// ordinary word at the end of an address ("Apt", "Me", "Or") is never read as a state.
const STATE_AT_END = /,\s*([A-Z]{2})(?:\s+\d{5}(?:-\d{4})?)?\s*$/;

/**
 * The state an address ends with, or null when it does not end with one. Unknown is never a
 * guess: no state at the end, or letters that are not a state, give null.
 */
export function stateFromAddress(address: string): UsStateCode | null {
  const code = STATE_AT_END.exec(address)?.[1];
  return code !== undefined && isUsStateCode(code) ? code : null;
}
