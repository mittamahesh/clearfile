import { createElement, isValidElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { jar } = vi.hoisted(() => ({ jar: new Map<string, string>() }));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name) } : undefined),
  }),
}));
vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Error(`redirect:${path}`);
  },
}));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("@clearfile/db", async (original) =>
  (await import("../../lib/test-support/live-db")).withPglite(await original()),
);
// The forms call server actions; here they only need to render.
vi.mock("../../app/(app)/settings/people-actions", () => ({
  addPersonAction: vi.fn(),
  removePersonAction: vi.fn(),
  changeRoleAction: vi.fn(),
  changePasswordAction: vi.fn(),
}));

import { SESSION_COOKIE, signSession, startSession } from "../../lib/auth/session";
import { resetDb } from "../../lib/live-db";
import { resetLive } from "../../lib/live-workspace";
import { recordPeopleEvent } from "../../lib/people/ledger";
import { resetRuntime } from "../../lib/runtime";
import { TEST_SECRET } from "../../lib/test-support/auth-fixtures";
import { freshDatabase, liveEnv } from "../../lib/test-support/live-db";
import { addSavedPerson } from "../../lib/test-support/saved-people";
import { AddPerson } from "./add-person";
import { ChangePassword } from "./change-password";
import { PeoplePanel } from "./people-panel";
import { PersonActions } from "./person-actions";
import { TemporaryPassword } from "./temporary-password";

const signInAs = (email: string, role: "processor" | "closer" | "manager", name: string) =>
  void jar.set(
    SESSION_COOKIE,
    signSession(startSession({ email, role, name }, Date.now()), TEST_SECRET),
  );
const render = async () => {
  const element = await PeoplePanel();
  return element === null || !isValidElement(element) ? "" : renderToStaticMarkup(element);
};

beforeEach(() => {
  jar.clear();
  for (const [name, value] of Object.entries(liveEnv())) vi.stubEnv(name, value);
});
afterEach(async () => {
  vi.unstubAllEnvs();
  resetRuntime();
  await resetLive();
  await resetDb();
  await freshDatabase();
});

describe("the People panel", () => {
  it("shows a manager everyone who can sign in, where each came from, and what can be changed", async () => {
    await addSavedPerson("ada@example.test", { name: "Ada Example", role: "closer" });
    signInAs("max@example.test", "manager", "Max Example");
    const html = await render();
    expect(html).toContain("People who can sign in");
    expect(html).toContain("4 can sign in");
    expect((html.match(/data-testid="person"/g) ?? []).length).toBe(4);
    expect(html).toContain("Set up by admin");
    expect(html).toContain("Added in app");
    expect(html).toContain("You");
    // Only the person added in the app has controls; the others say why they have none.
    expect(html.match(/Remove Ada Example/g)).toHaveLength(1);
    expect(html).not.toContain("Remove Pat Example");
    expect(html).not.toContain("Remove Max Example");
    expect(html).toContain("This is you. Ask another manager");
    expect(html).toContain("Set up by your administrator. Change it in the server settings.");
    expect(html).toContain("Add a person");
    expect(html).toContain("Recent changes to people");
    expect(html).toContain("Nothing yet.");
    // A manager set up by the administrator has no password to change here.
    expect(html).toContain("Your password is set by your administrator.");
  });

  it("shows recent changes, newest first, with 'added by'", async () => {
    signInAs("max@example.test", "manager", "Max Example");
    const { openLive } = await import("../../lib/live-workspace");
    expect(await openLive(liveEnv())).toBeDefined();
    const session = {
      email: "max@example.test",
      name: "Max Example",
      role: "manager" as const,
      payload: startSession({ email: "max@example.test", role: "manager", name: "Max Example" }, 1),
    };
    await recordPeopleEvent({
      action: "people.added",
      by: session,
      person: { email: "ada@example.test", name: "Ada Example", role: "closer" },
      after: "Ada Example (ada@example.test) was added as closer, added by Max Example",
      before: null,
      keepRecord: true,
    });
    const html = await render();
    expect(html).toContain("added by Max Example");
    expect(html).not.toContain("Nothing yet.");
  });

  it("shows a person added in the app only their own password form, never the list of people", async () => {
    await addSavedPerson("ada@example.test", { name: "Ada Example", role: "closer" });
    signInAs("ada@example.test", "closer", "Ada Example");
    const html = await render();
    expect(html).toContain("Your password");
    expect(html).toContain("Change your password");
    expect(html).not.toContain("People who can sign in");
    expect(html).not.toContain("Add a person");
    expect(html).not.toContain("pat@example.test");
  });

  it("shows nothing in the demo", async () => {
    vi.stubEnv("WORKSPACE_MODE", undefined);
    signInAs("max@example.test", "manager", "Max Example");
    expect(await render()).toBe("");
  });

  it("shows nothing with sign-in off", async () => {
    vi.stubEnv("AUTH_MODE", undefined);
    vi.stubEnv("WORKSPACE_MODE", undefined);
    expect(await render()).toBe("");
  });
});

describe("the forms", () => {
  const html = (element: Parameters<typeof renderToStaticMarkup>[0]) =>
    renderToStaticMarkup(element);

  it("labels every field of the add form and offers the three roles", () => {
    const out = html(createElement(AddPerson));
    for (const label of ["Name", "Email", "Role"]) expect(out).toContain(`>${label}</label>`);
    expect(out).toContain('aria-label="Add a person"');
    for (const role of ["Processor", "Closer", "Manager"])
      expect(out).toContain(`>${role}</option>`);
    expect(out).not.toContain("Client");
    expect(out).toContain("Add person");
    expect(out).not.toContain("Temporary password for");
  });

  it("labels the change-password fields, asks for 12 characters and uses the right autocomplete", () => {
    const out = html(createElement(ChangePassword));
    for (const label of ["Current password", "New password", "New password again"]) {
      expect(out).toContain(`>${label}</label>`);
    }
    expect(out).toContain('autoComplete="current-password"');
    expect(out.match(/autoComplete="new-password"/g)).toHaveLength(2);
    expect(out).toContain('minLength="12"');
    expect(out).toContain("At least 12 characters.");
  });

  it("names the person on every control that changes them, and starts with removal one step away", () => {
    const person = {
      name: "Ada Example",
      email: "ada@example.test",
      role: "closer" as const,
      roleLabel: "Closer",
      source: "app" as const,
      you: false,
    };
    const out = html(createElement(PersonActions, { person }));
    expect(out).toContain('aria-label="Change role for Ada Example"');
    expect(out).toContain("Save role");
    expect(out).toContain("Remove Ada Example");
    expect(out).not.toContain("Yes, remove");
    expect(out).toContain('name="email" value="ada@example.test"');
  });

  it("shows the temporary password with a Copy button, and says it is shown once", () => {
    const out = html(
      createElement(TemporaryPassword, {
        name: "Ada Example",
        password: "k7mn-p2xq-9trw-hb3c",
        onDone: () => undefined,
      }),
    );
    expect(out).toContain("Temporary password for Ada Example");
    expect(out).toContain("k7mn-p2xq-9trw-hb3c");
    expect(out).toContain(">Copy</button>");
    expect(out).toContain(">Done</button>");
    expect(out).toContain("shown only once");
  });
});
