import { FIELDS_BY_KIND } from "@clearfile/ai";
import { describe, expect, it } from "vitest";
import { choiceLabel } from "./choice-labels";

describe("choiceLabel", () => {
  it("says the answers in plain words", () => {
    expect(choiceLabel("permit_status", "no-open-permits")).toBe("No open permits");
    expect(choiceLabel("permit_status", "open-or-expired-permits")).toBe("Open or expired permits");
    expect(choiceLabel("finding", "none-found")).toBe("Nothing found");
    expect(choiceLabel("assessment_frequency", "semi-annually")).toBe("Twice a year");
  });

  it("uses the field to tell apart answers that share a word", () => {
    expect(choiceLabel("code_enforcement_status", "none")).toBe("No code enforcement");
    expect(choiceLabel("special_assessment_status", "none")).toBe("No special assessments");
    expect(choiceLabel("prior_years_taxes_owed", "no")).toBe("No taxes owed for prior years");
  });

  it("spaces out an answer it has no words for, and never loses it", () => {
    expect(choiceLabel("new_field", "brand-new_answer")).toBe("Brand new answer");
    expect(choiceLabel("permit_status", "something-else")).toBe("Something else");
    expect(choiceLabel("new_field", "--")).toBe("--");
  });

  it("has words for every answer a choice field can give today, so none is shown raw", () => {
    const answers = Object.values(FIELDS_BY_KIND)
      .flat()
      .filter((def) => def.type === "choice")
      .flatMap((def) => (def.choices ?? []).map((c) => ({ key: def.key, value: c.value })));
    expect(answers.length).toBeGreaterThan(10);
    for (const { key, value } of answers) {
      const label = choiceLabel(key, value);
      expect(label, `${key}: ${value}`).not.toBe(value);
      expect(label, `${key}: ${value}`).toMatch(/^[A-Z][a-z]/);
    }
  });
});
