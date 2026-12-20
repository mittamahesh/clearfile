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

describe("readCheckbox on a letter-spaced quote", () => {
  it.each([
    ["[ ] Y e s [X] N o", "no"],
    ["[X] Y e s [ ] N o", "yes"],
    ["Y e s [ X ] N o [ ]", "yes"],
    ["Y e s ☐ N o ☒", "no"],
    ["[X] Yes [ ] No", "yes"],
  ])("reads %s as %s", (quote, answer) => {
    expect(readCheckbox(quote, { spaced: true })).toBe(answer);
  });

  it.each([
    ["both boxes checked", "[X] Y e s [X] N o"],
    ["neither box checked", "[ ] Y e s [ ] N o"],
    ["one answer missing", "[X] Y e s"],
    ["a longer word that starts with No", "[X] Y e s [ ] N o t e"],
    ["lower case words", "[X] y e s [ ] n o"],
  ])("is unclear when there is %s", (_, quote) => {
    expect(readCheckbox(quote, { spaced: true })).toBeNull();
  });

  it("reads spaced words only when asked to: plain reading is unchanged", () => {
    expect(readCheckbox("[ ] Y e s [X] N o")).toBeNull();
  });
});
