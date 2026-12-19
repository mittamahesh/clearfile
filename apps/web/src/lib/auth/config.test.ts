import { afterEach, describe, expect, it, vi } from "vitest";
import { passwordEnv, TEST_SECRET } from "../test-support/auth-fixtures";
import { currentAuthConfig, MIN_SECRET_LENGTH, readAuthConfig } from "./config";

describe("readAuthConfig", () => {
  it("is off when AUTH_MODE is not set, or says off", () => {
    expect(readAuthConfig({})).toEqual({ mode: "off" });
    expect(readAuthConfig({ AUTH_MODE: "off" })).toEqual({ mode: "off" });
    expect(readAuthConfig({ AUTH_MODE: " OFF " })).toEqual({ mode: "off" });
  });

  it("is on when password mode is set up", () => {
    const config = readAuthConfig(passwordEnv());
    expect(config.mode).toBe("password");
    expect(config.mode === "password" && config.users).toHaveLength(3);
    expect(readAuthConfig(passwordEnv({ AUTH_MODE: "Password" })).mode).toBe("password");
  });

  it("fails closed for a mode it does not know, including an empty one", () => {
    for (const AUTH_MODE of ["", "  ", "on", "true", "pasword", "oidc", "none"]) {
      expect(readAuthConfig({ ...passwordEnv(), AUTH_MODE })).toEqual({ mode: "closed" });
    }
  });

  it("fails closed when the secret is missing or short", () => {
    expect(readAuthConfig(passwordEnv({ SESSION_SECRET: "" })).mode).toBe("closed");
    expect(
      readAuthConfig(passwordEnv({ SESSION_SECRET: "x".repeat(MIN_SECRET_LENGTH - 1) })).mode,
    ).toBe("closed");
    expect(
      readAuthConfig(passwordEnv({ SESSION_SECRET: "x".repeat(MIN_SECRET_LENGTH) })).mode,
    ).toBe("password");
    const { SESSION_SECRET: _, ...without } = passwordEnv();
    expect(readAuthConfig(without).mode).toBe("closed");
  });

  it("fails closed when there is no valid user", () => {
    expect(readAuthConfig(passwordEnv({ CLEARFILE_USERS: "[]" })).mode).toBe("closed");
    expect(readAuthConfig(passwordEnv({ CLEARFILE_USERS: "oops" })).mode).toBe("closed");
    expect(
      readAuthConfig(passwordEnv({}, [{ email: "a@b.test", name: "A", role: "client", hash: "x" }]))
        .mode,
    ).toBe("closed");
    const { CLEARFILE_USERS: _, ...without } = passwordEnv();
    expect(readAuthConfig(without).mode).toBe("closed");
  });

  it("never falls back to off once password mode is asked for", () => {
    expect(readAuthConfig({ AUTH_MODE: "password" })).toEqual({ mode: "closed" });
    expect(readAuthConfig({ AUTH_MODE: "password", SESSION_SECRET: TEST_SECRET })).toEqual({
      mode: "closed",
    });
  });
});

describe("currentAuthConfig", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("reads the real environment", () => {
    vi.stubEnv("AUTH_MODE", undefined);
    expect(currentAuthConfig()).toEqual({ mode: "off" });
    vi.stubEnv("AUTH_MODE", "password");
    expect(currentAuthConfig()).toEqual({ mode: "closed" });
  });
});
