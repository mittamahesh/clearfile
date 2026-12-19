/** What the password field and its Show / Hide button say and do for each state. */
export type PasswordToggle = {
  /** The input type: "password" hides the letters, "text" shows them. */
  type: "password" | "text";
  /** The word on the button. */
  text: "Show" | "Hide";
  /** The name the button has for a screen reader. It names the action the press will do. */
  label: "Show password" | "Hide password";
};

export function passwordToggle(shown: boolean): PasswordToggle {
  return shown
    ? { type: "text", text: "Hide", label: "Hide password" }
    : { type: "password", text: "Show", label: "Show password" };
}
