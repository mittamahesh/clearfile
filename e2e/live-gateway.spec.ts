import { expect, test } from "@playwright/test";
import { GATEWAY_URL, gateway, marker, readRequestBody, type Scenario } from "./gateway-fixtures";
import {
  contractText,
  freshContract,
  LIVE_URL,
  liveSignIn,
  pasteAndRead,
} from "./live-intake-fixtures";

// The scripted AI gateway (e2e/fake-gateway.ts) has to tell the truth about each failure the app
// must survive, or the checks built on it prove nothing. These talk to it directly.

const LINES = ["Property address: 1 Test Way, Austin, TX 78701", "Purchase price: $250,000.00"];

async function ask(request: Parameters<typeof gateway>[0], scenario: Scenario, temperature = 0) {
  return request.post(`${GATEWAY_URL}/v1/messages`, {
    data: readRequestBody([marker(scenario), ...LINES], temperature),
    headers: { "x-api-key": "test-only-not-a-real-key", "anthropic-version": "2023-06-01" },
  });
}

async function fields(response: Awaited<ReturnType<typeof ask>>) {
  const body = await response.json();
  return JSON.parse(body.content[0].text).fields as Record<
    string,
    { value: string | null; quote: string | null; page: number | null } | null
  >;
}

test.describe("the scripted AI gateway", () => {
  test("a good read quotes whole printed lines with their page", async ({ request }) => {
    const response = await ask(request, "good");
    expect(response.status()).toBe(200);
    const read = await fields(response);
    expect(read.property_address).toEqual({
      value: "1 Test Way, Austin, TX 78701",
      quote: LINES[0],
      page: 1,
    });
    expect(read.purchase_price).toEqual({ value: "250000.00", quote: LINES[1], page: 1 });
    const body = await response.json();
    expect(body.usage).toEqual({ input_tokens: 100, output_tokens: 50 });
  });

  test("the bad answers are bad in the way their name says", async ({ request }) => {
    expect((await ask(request, "http500")).status()).toBe(500);
    expect((await ask(request, "http429")).status()).toBe(429);
    const garbage = await (await ask(request, "garbage")).json();
    expect(() => JSON.parse(garbage.content[0].text)).toThrow();
    expect((await (await ask(request, "empty")).json()).content).toEqual([]);

    const partial = await fields(await ask(request, "partial"));
    expect(partial.property_address?.value).toBe("1 Test Way, Austin, TX 78701");

    const invented = await fields(await ask(request, "hallucinated-quote"));
    expect(invented.property_address?.quote).not.toBe(LINES[0]);
    expect(invented.property_address?.quote).toContain("Property address: 1 Test Way");

    const wrongPage = await fields(await ask(request, "wrong-page"));
    expect(wrongPage.property_address?.page).toBe(8);

    const calm = await fields(await ask(request, "disagree", 0));
    const odd = await fields(await ask(request, "disagree", 0.4));
    expect(calm.purchase_price?.value).toBe("250000.00");
    expect(odd.purchase_price?.value).toBe("400000.00");
  });

  test("a registered script answers exactly what it was given, and calls are counted", async ({
    request,
  }) => {
    const api = gateway(request);
    await api.script("exact", {
      fields: { purchase_price: { value: "1.00", quote: "Purchase price: $1.00", page: 1 } },
    });
    const before = (await api.calls()).length;
    const read = await fields(await ask(request, "exact"));
    expect(read).toEqual({
      purchase_price: { value: "1.00", quote: "Purchase price: $1.00", page: 1 },
    });
    const calls = await api.calls();
    expect(calls.length).toBe(before + 1);
    expect(calls.at(-1)).toMatchObject({ type: "read", scenario: "exact" });
    await api.reset();
  });
});

// The same gateway, reached by the live copy of the app (port 3104) through AI_BASE_URL.
test.describe("the live app on the scripted gateway", () => {
  test.use({ baseURL: LIVE_URL });

  test("reads a pasted contract through it, every value with its quote and page", async ({
    page,
    request,
  }, testInfo) => {
    const contract = freshContract("Harness", testInfo.project.name);
    const before = (await gateway(request).calls()).length;
    await liveSignIn(page);
    await pasteAndRead(page, contractText(contract));
    await expect(page).toHaveURL(/\/files\/new\?file=file-new-/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(contract.address);
    await expect(page.getByText("7 of 7 values accepted")).toBeVisible();
    await page.getByRole("button", { name: /Purchase price/ }).click();
    await expect(page.getByText("Page 1, word for word")).toBeVisible();
    await expect(
      page.getByText(`Page 1: \u201cPurchase price: ${contract.price}\u201d`),
    ).toBeVisible();
    // One type check and three reads reached the gateway for this paste, and nothing else.
    const calls = (await gateway(request).calls()).slice(before);
    expect(calls.map((c) => c.type).sort()).toEqual(["kind-check", "read", "read", "read"]);
  });
});
