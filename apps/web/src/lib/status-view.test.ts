import { describe, expect, it } from "vitest";
import { FILES, fileById, fileByToken } from "./demo-data";
import { buildStatusView, clientStepIndex } from "./status-view";

describe("clientStepIndex", () => {
  it("maps the eight internal stages onto the five client steps", () => {
    expect([0, 1, 2, 3, 4, 5, 6, 7].map(clientStepIndex)).toEqual([0, 1, 1, 2, 3, 4, 4, 5]);
    expect(clientStepIndex(-1)).toBe(0);
  });
});

describe("buildStatusView", () => {
  const maple = fileById("123-maple-st");
  const view = maple ? buildStatusView(maple) : null;

  it("tells the client where they stand in their own words", () => {
    expect(view?.address).toBe("123 Maple St");
    expect(view?.status).toEqual({ tone: "review", label: "Almost there" });
    expect(view?.closingLine).toBe("Closing on Tuesday, December 22");
    expect(view?.current).toBe(2);
    expect(view?.steps.map((s) => s.title)).toEqual([
      "Contract received",
      "Title search finished",
      "Collecting final documents",
      "Review your Closing Disclosure",
      "Sign and get your keys",
    ]);
  });

  it("shows detail for done and current steps only", () => {
    expect(view?.steps[0]?.detail).toBe("Dec 4");
    expect(view?.steps[2]?.detail).toContain("waiting on a few items");
    expect(view?.steps[3]?.detail).toBeUndefined();
  });

  it("lists what the client must do and who to call", () => {
    expect(view?.tasks.map((t) => t.action)).toEqual(["Upload ID", "Pick a time"]);
    expect(view?.tasksIntro).toBe("Two things, both before Monday.");
    expect(view?.closer).toEqual({ name: "Dana Kim", firstName: "Dana" });
    expect(view?.phone).toBe("(512) 555-0100");
  });

  it("says nothing is needed when there are no tasks", () => {
    const oak = fileById("48-oak-ave");
    expect(oak && buildStatusView(oak).tasksIntro).toMatch(/^Nothing needed from you/);
  });

  it("falls back to a count when a task list has no intro", () => {
    const file = maple && { ...maple, client: { ...maple.client, tasksDue: "" } };
    expect(file && buildStatusView(file).tasksIntro).toBe("2 things we need from you.");
  });

  it("speaks in the past tense once a file has closed", () => {
    const pine = fileById("62-pine-hollow");
    const closed = pine && buildStatusView(pine);
    expect(closed?.closingLine).toBe("Closed on Tuesday, December 15");
    expect(closed?.current).toBe(5);
  });

  it("never leaks internal stage names or staff-only fields", () => {
    for (const file of FILES) {
      const text = JSON.stringify(buildStatusView(file));
      expect(text).not.toMatch(/money gate|chasing|requirements|per diem|routing/i);
    }
  });
});

describe("status tokens", () => {
  it("are unique, unguessable-looking and resolve back to their file", () => {
    const tokens = FILES.map((f) => f.statusToken);
    expect(new Set(tokens).size).toBe(FILES.length);
    for (const file of FILES) {
      expect(file.statusToken).toMatch(/^[a-z]+-[a-z0-9]{6}$/);
      expect(fileByToken(file.statusToken)?.id).toBe(file.id);
    }
    expect(fileByToken("nope")).toBeUndefined();
  });
});
