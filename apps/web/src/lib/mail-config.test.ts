import { describe, expect, it } from "vitest";
import {
  createMailProvider,
  MAIL_BROKEN_MESSAGE,
  MAIL_NOT_SET_UP_MESSAGE,
  type MailSetup,
  readMailSetup,
  sendingView,
} from "./mail-config";

/** A complete, made-up setup. Nothing here is a real key or address. */
const GOOD = {
  MAIL_PROVIDER: "resend",
  MAIL_API_KEY: "test-key-not-real",
  MAIL_FROM: "Office <orders@example.test>",
};

function on(env: Record<string, string | undefined>): Extract<MailSetup, { mode: "on" }> {
  const setup = readMailSetup(env);
  if (setup.mode !== "on") throw new Error(`expected a working setup, got ${setup.mode}`);
  return setup;
}

describe("readMailSetup", () => {
  it("is off when no provider is named, whatever else is set", () => {
    expect(readMailSetup({})).toEqual({ mode: "off" });
    expect(readMailSetup({ MAIL_PROVIDER: "  ", MAIL_API_KEY: "k" })).toEqual({ mode: "off" });
    expect(readMailSetup({ MAIL_API_KEY: "k", MAIL_FROM: GOOD.MAIL_FROM })).toEqual({
      mode: "off",
    });
  });

  it("is on with a provider, a key and a verified sender", () => {
    const setup = on({ ...GOOD, MAIL_PROVIDER: " Resend " });
    expect(setup.route.from).toBe("Office <orders@example.test>");
    expect(setup.route.replyTo).toBeUndefined();
    expect(setup.route.policy.restricted).toBe(false);
    expect(setup.baseUrl).toBeUndefined();
  });

  it("takes a reply-to address and treats a blank one as none", () => {
    expect(on({ ...GOOD, MAIL_REPLY_TO: "desk@example.test" }).route.replyTo).toBe(
      "desk@example.test",
    );
    expect(on({ ...GOOD, MAIL_REPLY_TO: "  " }).route.replyTo).toBeUndefined();
  });

  it("turns test mode on with an allowlist of addresses and domains", () => {
    const { route } = on({
      ...GOOD,
      MAIL_ALLOWED_RECIPIENTS: "ari@agent.example.test, @office.example.test",
    });
    expect(route.policy.restricted).toBe(true);
    expect(route.policy.entries).toEqual(["ari@agent.example.test", "@office.example.test"]);
  });

  it.each([
    ["an unknown provider", { MAIL_PROVIDER: "carrier-pigeon" }],
    ["no key", { MAIL_API_KEY: undefined }],
    ["a blank key", { MAIL_API_KEY: "   " }],
    ["a key with a space in it", { MAIL_API_KEY: "two words" }],
    ["a key with a line break", { MAIL_API_KEY: "key\nX-Header: 1" }],
    ["no sender", { MAIL_FROM: undefined }],
    ["a sender that is not an address", { MAIL_FROM: "Office" }],
    ["a sender with two addresses", { MAIL_FROM: "a@example.test, b@example.test" }],
    ["a reply-to that is not an address", { MAIL_REPLY_TO: "not an address" }],
    ["an allowlist that is empty but present", { MAIL_ALLOWED_RECIPIENTS: "" }],
    ["an allowlist that is only blanks", { MAIL_ALLOWED_RECIPIENTS: " , " }],
    ["an allowlist with a wildcard", { MAIL_ALLOWED_RECIPIENTS: "*" }],
    ["an allowlist with a typo", { MAIL_ALLOWED_RECIPIENTS: "ari@agent" }],
    ["a bad base url", { MAIL_BASE_URL: "not a url" }],
    ["a base url on plain http to another machine", { MAIL_BASE_URL: "http://mail.example.test" }],
    ["a base url with a password", { MAIL_BASE_URL: "https://user:pw@mail.example.test" }],
    ["a base url that is another kind of address", { MAIL_BASE_URL: "ftp://127.0.0.1" }],
  ])("is broken, and sends nothing, with %s", (_what, change) => {
    expect(readMailSetup({ ...GOOD, ...change })).toEqual({ mode: "broken" });
  });

  it("accepts a base url on this machine or over https, for tests", () => {
    expect(on({ ...GOOD, MAIL_BASE_URL: "http://127.0.0.1:5555/" }).baseUrl).toBe(
      "http://127.0.0.1:5555",
    );
    expect(on({ ...GOOD, MAIL_BASE_URL: "http://localhost:5555" }).baseUrl).toBe(
      "http://localhost:5555",
    );
    expect(on({ ...GOOD, MAIL_BASE_URL: "https://mail.example.test/v1" }).baseUrl).toBe(
      "https://mail.example.test",
    );
  });
});

describe("the provider the app sends with", () => {
  const calls: Array<{ url: string; body: Record<string, unknown> }> = [];
  const fakeFetch = (async (url: string, init: RequestInit) => {
    calls.push({ url, body: JSON.parse(String(init.body)) });
    return new Response(JSON.stringify({ id: "msg-1" }), { status: 200 });
  }) as unknown as typeof fetch;
  const message = (to: string) => ({
    from: GOOD.MAIL_FROM,
    to,
    subject: "s",
    text: "t",
    idempotencyKey: "k",
  });

  it("sends to the one bare address", async () => {
    calls.length = 0;
    const provider = createMailProvider(
      on({ ...GOOD, MAIL_BASE_URL: "http://127.0.0.1:9" }),
      fakeFetch,
    );
    expect(await provider.send(message("Ari <ari@agent.example.test>"))).toEqual({
      status: "accepted",
      messageId: "msg-1",
    });
    expect(calls[0]?.url).toBe("http://127.0.0.1:9/emails");
    expect(calls[0]?.body.to).toEqual(["ari@agent.example.test"]);
  });

  it("cannot be asked to write to anyone outside the allowlist: the provider is never called", async () => {
    calls.length = 0;
    const provider = createMailProvider(
      on({ ...GOOD, MAIL_ALLOWED_RECIPIENTS: "@office.example.test" }),
      fakeFetch,
    );
    for (const to of [
      "x@elsewhere.test",
      "Eve <eve@elsewhere.test>",
      "a@office.example.test, b@elsewhere.test",
    ]) {
      const result = await provider.send(message(to));
      expect(result.status).toBe("refused");
    }
    expect(calls).toEqual([]);
    expect((await provider.send(message("ok@office.example.test"))).status).toBe("accepted");
    expect(calls).toHaveLength(1);
  });

  it("uses the real fetch when none is given", async () => {
    const provider = createMailProvider(on({ ...GOOD, MAIL_BASE_URL: "http://127.0.0.1:9" }));
    expect((await provider.send(message("a@example.test"))).status).toBe("unknown");
  });
});

describe("sendingView", () => {
  it("the demo is the demo, whatever is set", () => {
    expect(sendingView("demo", GOOD)).toEqual({ kind: "demo" });
  });

  it("a live office with nothing set says plainly that sending is not set up", () => {
    expect(sendingView("live", {})).toEqual({ kind: "off", message: MAIL_NOT_SET_UP_MESSAGE });
    expect(MAIL_NOT_SET_UP_MESSAGE).toBe(
      "Sending is not set up: approval records your decision only.",
    );
  });

  it("a wrong setup says so, without repeating any setting", () => {
    const view = sendingView("live", { ...GOOD, MAIL_API_KEY: undefined });
    expect(view).toEqual({ kind: "off", message: MAIL_BROKEN_MESSAGE });
    expect(JSON.stringify(view)).not.toContain("orders@example.test");
  });

  it("a working setup is ready, and test mode names what is allowed", () => {
    expect(sendingView("live", GOOD)).toEqual({ kind: "ready", testMode: null });
    const view = sendingView("live", {
      ...GOOD,
      MAIL_ALLOWED_RECIPIENTS: "ari@agent.example.test",
    });
    expect(view).toEqual({
      kind: "ready",
      testMode: "Test mode: only these addresses can be written to: ari@agent.example.test.",
    });
  });
});
