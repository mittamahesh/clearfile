import type { APIRequestContext } from "@playwright/test";

/**
 * The scripted AI gateway the live-workspace copy of the app (port 3104) talks to. See
 * e2e/fake-gateway.ts for what it answers and how a test picks the answer. Everything is made up.
 */
export const GATEWAY_PORT = 54330;
export const GATEWAY_URL = `http://127.0.0.1:${GATEWAY_PORT}`;
/** A made-up key. The app sends it to the fake gateway only, which never looks at it. */
export const GATEWAY_KEY = "test-only-not-a-real-key";

export type Scenario =
  | "good"
  | "partial"
  | "hallucinated-quote"
  | "wrong-value"
  | "wrong-page"
  | "disagree"
  | "obey-injection"
  | "wrong-kind"
  | "garbage"
  | "empty"
  | "http500"
  | "http429"
  | "reset"
  | "hang"
  | "slow"
  | `reads-${string}`
  | (string & {});

/** A line to put inside a document so the fake gateway answers it with this scenario. */
export const marker = (scenario: Scenario): string => `[[fake-ai:${scenario}]]`;

export type GatewayCall = {
  n: number;
  type: "kind-check" | "bundle" | "read" | "resale" | "scan" | "other";
  scenario: string;
  temperature: number | null;
};

export type ScriptedField = { value: string | null; quote: string | null; page: number | null };

/** What a test can ask of the fake gateway. */
export function gateway(request: APIRequestContext) {
  const post = (path: string, data: unknown) =>
    request.post(`${GATEWAY_URL}/__control/${path}`, { data });
  return {
    /** Every call it has answered since it started, oldest first. */
    async calls(): Promise<GatewayCall[]> {
      return (await request.get(`${GATEWAY_URL}/__control/calls`)).json();
    },
    /** For documents with no marker (a scan has none to carry). Put it back with reset(). */
    async setDefault(name: Scenario): Promise<void> {
      await post("default", { name });
    },
    /** Answers exactly these fields for every read of a document holding marker(name). */
    async script(
      name: string,
      script: {
        kind?: string;
        fields: Record<string, ScriptedField | null>;
        answer?: unknown;
        /** What the check for several documents in one PDF says of each page it is shown, in order. */
        bundle?: { kind: string; label: string; startsNewDocument: boolean }[];
      },
    ): Promise<void> {
      await post("script", { name, ...script });
    },
    async reset(): Promise<void> {
      await post("reset", {});
    },
  };
}

/** A request shaped like the app's own read of a purchase contract, for talking to the gateway directly. */
export function readRequestBody(lines: string[], temperature = 0) {
  return {
    model: "test-model",
    max_tokens: 1500,
    temperature,
    system: "You read title and closing documents and copy out field values.",
    messages: [
      {
        role: "user",
        content: [
          "Document id: doc-test",
          "Document type: purchase-contract",
          "",
          "Fields to read:",
          "- property_address (Property address): The street address.",
          "- purchase_price (Purchase price): The purchase price.",
          "",
          "Document:",
          ["=== Page 1 ===", ...lines].join("\n"),
        ].join("\n"),
      },
    ],
  };
}
