import { describe, expect, it } from "vitest";
import { temporaryPassword } from "./temporary-password";

describe("temporaryPassword", () => {
  it("is four groups of four from an alphabet with nothing easy to misread", () => {
    for (let i = 0; i < 200; i += 1) {
      expect(temporaryPassword()).toMatch(
        /^[abcdefghjkmnpqrstuvwxyz23456789]{4}(-[abcdefghjkmnpqrstuvwxyz23456789]{4}){3}$/,
      );
    }
  });

  it("is different every time", () => {
    const seen = new Set(Array.from({ length: 200 }, () => temporaryPassword()));
    expect(seen.size).toBe(200);
  });

  it("uses the random source it is given, one symbol at a time, below the alphabet's length", () => {
    const asked: number[] = [];
    const password = temporaryPassword((below) => {
      asked.push(below);
      return 0;
    });
    expect(password).toBe("aaaa-aaaa-aaaa-aaaa");
    expect(asked).toHaveLength(16);
    expect(new Set(asked)).toEqual(new Set([31]));
  });
});
