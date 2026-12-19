import { randomInt } from "node:crypto";

/** No 0, o, 1, l or i, so a password read aloud or copied by eye is not mistaken. 31 symbols. */
const ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";
const GROUPS = 4;
const GROUP_LENGTH = 4;

/**
 * A new random password for someone just added: four groups of four, such as `k7mn-p2xq-9trw-hb3c`
 * (16 symbols of 31, about 79 bits). It is made on the server from the operating system's random
 * source, shown once, and only its scrypt hash is kept. Pass `pick` only in a test.
 */
export function temporaryPassword(pick: (below: number) => number = randomInt): string {
  const groups: string[] = [];
  for (let g = 0; g < GROUPS; g += 1) {
    let group = "";
    for (let i = 0; i < GROUP_LENGTH; i += 1) group += ALPHABET.charAt(pick(ALPHABET.length));
    groups.push(group);
  }
  return groups.join("-");
}
