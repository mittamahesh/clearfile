import { describe, expect, it } from "vitest";
import { readCheckbox } from "./resale-checkbox";

describe("readCheckbox", () => {
  it.each([
    ["Right of first refusal: [ ] Yes [X] No", "no"],
    ["Foreclose: [X] Yes [ ] No", "yes"],
    ["Foreclose: (X) YES ( ) NO", "yes"],
    ["Refusal: Yes [ ] No [X]", "no"],
    ["Refusal: Yes ☒ No ☐", "yes"],
    ["Refusal: ☐ Yes ☒ No", "no"],
    ["Refusal: [ ] Yes [✓] No", "no"],
  ])("reads %s as %s", (quote, answer) => {
    expect(readCheckbox(quote)).toBe(answer);
  });

  it.each([
    ["both boxes checked", "[X] Yes [X] No"],
    ["neither box checked", "[ ] Yes [ ] No"],
    ["one answer missing", "[X] Yes"],
    ["three answers", "[X] Yes [ ] No [ ] N/A"],
    ["a word for both answers", "[X] Yes No [ ]"],
    ["no boxes at all", "Right of first refusal: No"],
    ["both words the same", "[X] Yes [ ] Yes"],
    ["empty", ""],
  ])("is unclear when there is %s", (_, quote) => {
    expect(readCheckbox(quote)).toBeNull();
  });
});
