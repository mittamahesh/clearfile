import { createDemoRuntime, SYSTEM_ACTOR } from "@clearfile/workflows";
import { describe, expect, it } from "vitest";
import { ACTOR_COOKIE, parseActingRole, STAFF_CHOICES } from "./act-as";
import { actorName, closerOf, fileOwner, memberOf, ROLE_LABEL, staff } from "./team";

const { ctx } = createDemoRuntime({ env: {} });

describe("parseActingRole", () => {
  it("reads the three staff roles from the cookie", () => {
    expect(ACTOR_COOKIE).toBe("clearfile-acting-as");
    expect(parseActingRole("processor")).toBe("processor");
    expect(parseActingRole("manager")).toBe("manager");
    expect(STAFF_CHOICES.map((c) => c.label)).toEqual(["Processor", "Closer", "Manager"]);
  });

  it("falls back to closer for anything else, and never to a client", () => {
    expect(parseActingRole(undefined)).toBe("closer");
    expect(parseActingRole("client")).toBe("closer");
    expect(parseActingRole("admin")).toBe("closer");
  });
});

describe("team", () => {
  it("lists staff only, with role words", () => {
    expect(staff(ctx).map((u) => u.id)).toEqual(["user-pat", "user-cleo", "user-max"]);
    expect(memberOf(staff(ctx)[0] as never)).toEqual({
      id: "user-pat",
      name: "Pat Processor",
      role: ROLE_LABEL.processor,
    });
  });

  it("names the assistant as 'assistant', people by name, and unknown ids as Someone", () => {
    expect(actorName(ctx, SYSTEM_ACTOR)).toBe("assistant");
    expect(actorName(ctx, "user-cleo")).toBe("Cleo Closer");
    expect(actorName(ctx, "user-nobody")).toBe("Someone");
  });

  it("gives early files to the processor and later ones to the closer", () => {
    const file = (id: string) => ctx.store.files.get(ctx.tenantId, id);
    const maple = file("file-123-maple");
    const oak = file("file-48-oak");
    if (!maple || !oak) throw new Error("seed changed");
    expect(fileOwner(ctx, maple).name).toBe("Pat Processor");
    expect(fileOwner(ctx, oak).name).toBe("Cleo Closer");
    expect(closerOf(ctx).name).toBe("Cleo Closer");
  });
});
