import { describe, expect, it } from "vitest";
import { createResendProvider, RESEND_URL } from "./resend";
import type { MailMessage } from "./types";

const message: MailMessage = {
  from: "Office <orders@example.test>",
  to: "ari@agent.example.test",
  subject: "Please send the HOA letter",
  text: "Hello Ari.",
  idempotencyKey: "cf-draft-1-abc-1",
};

type Call = { url: string; init: RequestInit };

function fakeFetch(answer: Response | Error): { fetch: typeof fetch; calls: Call[] } {
  const calls: Call[] = [];
  return {
    calls,
    fetch: (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      if (answer instanceof Error) throw answer;
      return answer.clone();
    }) as unknown as typeof fetch,
  };
}

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

describe("the Resend provider", () => {
  it("posts one message with a Bearer key and returns the provider's id", async () => {
    const f = fakeFetch(json(200, { id: "re_123" }));
    const provider = createResendProvider({ apiKey: "test-key-not-real", fetch: f.fetch });
    expect(provider.name).toBe("resend");
    const result = await provider.send({ ...message, replyTo: "desk@example.test" });
    expect(result).toEqual({ status: "accepted", messageId: "re_123" });
    const [call] = f.calls;
    expect(call?.url).toBe(`${RESEND_URL}/emails`);
    expect(call?.init.method).toBe("POST");
    expect(call?.init.redirect).toBe("error");
    expect(call?.init.headers).toEqual({
      authorization: "Bearer test-key-not-real",
      "content-type": "application/json",
      "idempotency-key": "cf-draft-1-abc-1",
    });
    expect(JSON.parse(String(call?.init.body))).toEqual({
      from: message.from,
      to: [message.to],
      subject: message.subject,
      text: message.text,
      reply_to: "desk@example.test",
    });
  });

  it("leaves reply_to out when there is none, and can talk to another address", async () => {
    const f = fakeFetch(json(200, { id: "re_1" }));
    const provider = createResendProvider({
      apiKey: "k",
      baseUrl: "http://127.0.0.1:9999/",
      fetch: f.fetch,
    });
    await provider.send(message);
    expect(f.calls[0]?.url).toBe("http://127.0.0.1:9999/emails");
    expect(JSON.parse(String(f.calls[0]?.init.body))).not.toHaveProperty("reply_to");
  });

  it("uses the real fetch when none is given", async () => {
    const provider = createResendProvider({
      apiKey: "k",
      baseUrl: "http://127.0.0.1:9",
      timeoutMs: 500,
    });
    expect(await provider.send(message)).toMatchObject({ status: "unknown" });
  });

  it.each([
    [400, { name: "validation_error", message: "The `to` field is wrong.\nBcc: x" }, "rejected"],
    [422, {}, "rejected"],
    [404, "not json", "rejected"],
    [429, { message: "slow down" }, "rejected"],
    [401, { message: "API key is invalid" }, "rejected"],
    [403, {}, "rejected"],
    [409, { message: "same key in flight" }, "unknown"],
    [500, {}, "unknown"],
    [503, { message: "down" }, "unknown"],
  ] as const)("an answer of %i is %s", async (status, body, expected) => {
    const f = fakeFetch(
      typeof body === "string" ? new Response(body, { status }) : json(status, body),
    );
    const result = await createResendProvider({ apiKey: "k", fetch: f.fetch }).send(message);
    expect(result.status).toBe(expected);
  });

  it("says what a refused key or a busy provider means, in plain words", async () => {
    const busy = await createResendProvider({
      apiKey: "k",
      fetch: fakeFetch(json(429, {})).fetch,
    }).send(message);
    expect(busy).toEqual({
      status: "rejected",
      reason: "The mail provider is busy. Try again in a minute.",
    });
    const auth = await createResendProvider({
      apiKey: "super-secret-value",
      fetch: fakeFetch(json(401, { message: "bad key super-secret-value" })).fetch,
    }).send(message);
    expect(auth.status === "rejected" && auth.reason).toContain("sending domain is verified");
    // The provider's own words are never copied into the key's answer, and the key is never echoed.
    expect(JSON.stringify(auth)).not.toContain("super-secret-value");
  });

  it("keeps the provider's reason short and on one line", async () => {
    const f = fakeFetch(json(422, { message: `bad\nthing ${"x".repeat(500)}` }));
    const result = await createResendProvider({ apiKey: "k", fetch: f.fetch }).send(message);
    expect(result.status).toBe("rejected");
    const reason = result.status === "rejected" ? result.reason : "";
    expect(reason).not.toContain("\n");
    expect(reason.length).toBeLessThan(260);
  });

  it("a 2xx with no id is unknown, never sent", async () => {
    for (const body of [{}, { id: "" }, { id: 7 }, null, []]) {
      const f = fakeFetch(json(200, body));
      const result = await createResendProvider({ apiKey: "k", fetch: f.fetch }).send(message);
      expect(result.status).toBe("unknown");
    }
  });

  it("a timeout and a dropped connection are unknown", async () => {
    const timeout = Object.assign(new Error("slow"), { name: "TimeoutError" });
    const a = await createResendProvider({ apiKey: "k", fetch: fakeFetch(timeout).fetch }).send(
      message,
    );
    expect(a).toEqual({ status: "unknown", reason: "The mail provider did not answer in time." });
    const b = await createResendProvider({
      apiKey: "k",
      fetch: fakeFetch(new TypeError("fetch failed")).fetch,
    }).send(message);
    expect(b).toEqual({ status: "unknown", reason: "The mail provider could not be reached." });
    const c = await createResendProvider({
      apiKey: "k",
      fetch: fakeFetch("weird" as unknown as Error).fetch,
    }).send(message);
    expect(c.status).toBe("unknown");
  });

  it("really times out on a server that never answers", async () => {
    const hang: typeof fetch = (_url, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(init.signal?.reason));
      });
    const result = await createResendProvider({ apiKey: "k", fetch: hang, timeoutMs: 20 }).send(
      message,
    );
    expect(result).toEqual({
      status: "unknown",
      reason: "The mail provider did not answer in time.",
    });
  });
});
