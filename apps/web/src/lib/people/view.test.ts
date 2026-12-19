import { describe, expect, it } from "vitest";
import type { PersonRow } from "./service";
import { canChange, ROLE_CHOICES, SOURCE_LABEL, whyFixed } from "./view";

const row = (changes: Partial<PersonRow> = {}): PersonRow => ({
  name: "Ada Example",
  email: "ada@example.test",
  role: "closer",
  roleLabel: "Closer",
  source: "app",
  you: false,
  ...changes,
});

describe("the People section's words and rules", () => {
  it("says where a person came from in plain words", () => {
    expect(SOURCE_LABEL).toEqual({ admin: "Set up by admin", app: "Added in app" });
  });

  it("offers the three roles that can sign in, and not the client", () => {
    expect(ROLE_CHOICES).toEqual([
      { value: "processor", label: "Processor" },
      { value: "closer", label: "Closer" },
      { value: "manager", label: "Manager" },
    ]);
  });

  it("lets a manager change people added in the app, but not the admin's people or themselves", () => {
    expect(canChange(row())).toBe(true);
    expect(canChange(row({ source: "admin" }))).toBe(false);
    expect(canChange(row({ you: true }))).toBe(false);
  });

  it("explains why a person cannot be changed, and says nothing for one who can", () => {
    expect(whyFixed(row())).toBeNull();
    expect(whyFixed(row({ source: "admin" }))).toContain("administrator");
    expect(whyFixed(row({ you: true, source: "admin" }))).toContain("This is you");
  });
});
