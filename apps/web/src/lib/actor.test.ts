import { beforeEach, describe, expect, it, vi } from "vitest";

const jar = new Map<string, string>();
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name) } : undefined),
  }),
}));

import { getActor } from "./actor";
import { resetRuntime } from "./runtime";
import { ACT_AS_COOKIE } from "./workspace/act-as";

beforeEach(() => {
  jar.clear();
  resetRuntime();
});

describe("getActor", () => {
  it("is the closer when nobody has chosen", async () => {
    expect((await getActor()).name).toBe("Cleo Closer");
  });

  it("is whoever the sidebar switcher chose", async () => {
    jar.set(ACT_AS_COOKIE, "processor");
    expect((await getActor()).role).toBe("processor");
    jar.set(ACT_AS_COOKIE, "manager");
    expect((await getActor()).name).toBe("Max Manager");
  });

  it("ignores a cookie that names a role we do not offer", async () => {
    jar.set(ACT_AS_COOKIE, "client");
    expect((await getActor()).role).toBe("closer");
  });
});
