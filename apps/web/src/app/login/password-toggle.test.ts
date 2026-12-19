import { describe, expect, it } from "vitest";
import { passwordToggle } from "./password-toggle";

describe("passwordToggle", () => {
  it("hides the password and offers to show it", () => {
    expect(passwordToggle(false)).toEqual({
      type: "password",
      text: "Show",
      label: "Show password",
    });
  });

  it("shows the password and offers to hide it", () => {
    expect(passwordToggle(true)).toEqual({ type: "text", text: "Hide", label: "Hide password" });
  });
});
