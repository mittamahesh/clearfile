import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const jar = vi.hoisted(() => ({ value: undefined as string | undefined, fails: false }));

vi.mock("next/headers", () => ({
  cookies: async () => {
    if (jar.fails) throw new Error("outside a request");
    return { get: (name: string) => (name === "clearfile-tz" ? { value: jar.value } : undefined) };
  },
}));
// A request's cache keeps one value; outside a request React's cache does not. Act like a request.
vi.mock("react", async (original) => ({
  ...(await original<typeof import("react")>()),
  cache: <T>(fn: () => T) => {
    let made: { value: T } | undefined;
    return () => {
      made ??= { value: fn() };
      return made.value;
    };
  },
}));

const load = async () => {
  vi.resetModules();
  return import("./viewer-zone");
};

describe("the viewer's zone for a request", () => {
  beforeEach(() => {
    jar.value = undefined;
    jar.fails = false;
  });
  afterEach(() => vi.unstubAllEnvs());

  it("reads a valid cookie in a live workspace", async () => {
    vi.stubEnv("WORKSPACE_MODE", "live");
    jar.value = "Asia%2FKolkata";
    const { rememberViewerZone, viewerZone } = await load();
    expect(viewerZone()).toBeNull();
    await rememberViewerZone();
    expect(viewerZone()).toBe("Asia/Kolkata");
  });

  it("is null when the cookie is missing or not a real zone", async () => {
    vi.stubEnv("WORKSPACE_MODE", "live");
    const first = await load();
    await first.rememberViewerZone();
    expect(first.viewerZone()).toBeNull();
    jar.value = "Mars/Base";
    const second = await load();
    await second.rememberViewerZone();
    expect(second.viewerZone()).toBeNull();
  });

  it("is null outside a request, where cookies cannot be read", async () => {
    vi.stubEnv("WORKSPACE_MODE", "live");
    jar.fails = true;
    const { rememberViewerZone, viewerZone } = await load();
    await rememberViewerZone();
    expect(viewerZone()).toBeNull();
  });

  it("is never read in the demo", async () => {
    jar.value = "Asia/Kolkata";
    const { rememberViewerZone, viewerZone } = await load();
    await rememberViewerZone();
    expect(viewerZone()).toBeNull();
  });
});
