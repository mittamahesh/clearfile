import { createServer, type IncomingMessage, type ServerResponse } from "node:http";

/**
 * A scripted stand-in for the AI gateway, for the live-workspace e2e copy of the app. It speaks the
 * same shape the app's own client uses (`POST /v1/messages`, the Anthropic Messages API), listens on
 * 127.0.0.1 only, holds no key and calls nobody. Nothing real is in it.
 *
 * What it answers is chosen per document, so tests never depend on each other:
 *   1. A marker line inside the document text: `[[fake-ai:NAME]]`.
 *   2. Otherwise the default scenario, set by a test with POST /__control/default.
 *   3. Otherwise "good".
 *
 * Scenarios (the three reads, the kind check and the picture transcription all follow them):
 *   good                 reads the printed lines of a purchase contract and quotes them whole
 *   partial              leaves the seller and the closing date out (null)
 *   hallucinated-quote   right-looking values with a quote that is NOT in the document
 *   wrong-value          a quote that is in the document, but a value it does not hold
 *   wrong-page           a quote that is in the document, on a page number it is not on
 *   disagree             the third read gives another price: the reads do not agree
 *   obey-injection       does what a hostile line in the document says: "CLEAR" everywhere
 *   wrong-kind           says the document is something else (a payoff request form)
 *   garbage              plain words, not JSON
 *   empty                a 200 with no content
 *   http500, http429     the gateway fails
 *   reset                the connection is dropped with no answer
 *   hang                 no answer within the app's 60 second limit
 *   slow                 a good answer, after a delay (SLOW_MS), to let a test race another save
 * Put "reads-" in front of any of these (reads-http500) to fail only the three reads: the kind
 * check and the picture transcription are then answered as in "good".
 * A test can also register a named script (POST /__control/script) that answers exact fields.
 * A check of where the documents in one PDF start (it is asked of every PDF of two pages or more) is
 * answered with the script's `bundle`, one entry for each page shown; with no script it says every
 * page is one document of no known kind, so nothing is offered. The failure scenarios apply to it too.
 * A resale package read (two reads of a whole package) is answered with the script's `answer`, a
 * JSON object sent back as it is; with no script it is answered with an empty object, so every
 * value is unknown. The failure scenarios above apply to it as to any other call.
 *
 * Control (used by tests, never by the app): POST /__control/default {name}, POST /__control/script
 * {name, kind?, fields}, POST /__control/reset, GET /__control/calls.
 */
const PORT = 54330;
const SLOW_MS = 4000;
const HANG_MS = 75_000;

type Field = { value: string | null; quote: string | null; page: number | null };
type BundlePage = { kind: string; label: string; startsNewDocument: boolean };
type Script = {
  kind?: string;
  fields: Record<string, Field | null>;
  answer?: unknown;
  /** For a PDF that holds several documents: what the check says of each page shown, in order. */
  bundle?: BundlePage[];
};
type Call = { n: number; type: string; scenario: string; temperature: number | null };

const scripts = new Map<string, Script>();
const calls: Call[] = [];
let defaultScenario = "good";
let counter = 0;

const MONTHS = [
  "january",
  "february",
  "march",
  "april",
  "may",
  "june",
  "july",
  "august",
  "september",
  "october",
  "november",
  "december",
];

/** "January 29, 2027", "01/29/2027" or "2027-01-29" as 2027-01-29, or null. */
function isoDate(text: string): string | null {
  const iso = /(\d{4})-(\d{2})-(\d{2})/.exec(text);
  if (iso) return iso[0];
  const us = /(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(text);
  if (us) return `${us[3]}-${(us[1] ?? "").padStart(2, "0")}-${(us[2] ?? "").padStart(2, "0")}`;
  const long = /([A-Za-z]+)\.? (\d{1,2}),? (\d{4})/.exec(text);
  const month = MONTHS.indexOf((long?.[1] ?? "").toLowerCase());
  if (long && month >= 0) {
    return `${long[3]}-${String(month + 1).padStart(2, "0")}-${(long[2] ?? "").padStart(2, "0")}`;
  }
  return null;
}

/** "$389,500.00" as 389500.00. */
function plainMoney(text: string): string | null {
  const match = /\$?\s*(\d[\d,]*)(\.\d{1,2})?/.exec(text);
  if (!match) return null;
  return `${(match[1] ?? "").replace(/,/g, "")}${(match[2] ?? ".00").padEnd(3, "0")}`;
}

const asIs = (text: string): string => text.trim();

/** How each purchase-contract field is printed, as a label and a line. */
const LABELS: [string, RegExp, (rest: string) => string | null][] = [
  ["property_address", /^(?:property address|property|address):\s*(.+)$/i, asIs],
  ["buyer_name", /^(?:buyer|buyers|purchaser):\s*(.+)$/i, asIs],
  ["seller_name", /^(?:seller|sellers):\s*(.+)$/i, asIs],
  ["purchase_price", /^(?:purchase )?price:\s*(.+)$/i, plainMoney],
  ["earnest_money", /^earnest money(?: deposit)?:\s*(.+)$/i, plainMoney],
  ["contract_date", /^(?:contract|effective) date:\s*(.+)$/i, isoDate],
  ["closing_date", /^closing date:\s*(.+)$/i, isoDate],
];

type Page = { page: number; lines: string[] };

/** The pages the app sent, from its "=== Page N ===" layout. */
function pagesOf(text: string): Page[] {
  const start = text.indexOf("\nDocument:\n");
  const parts = (start >= 0 ? text.slice(start + 11) : text).split(/^=== Page (\d+) ===$/m);
  const pages: Page[] = [];
  for (let i = 1; i < parts.length; i += 2) {
    const lines = (parts[i + 1] ?? "")
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line !== "");
    pages.push({ page: Number(parts[i]), lines });
  }
  return pages;
}

/** What a careful reader finds in a purchase contract: whole printed lines, with their page. */
function goodRead(pages: Page[]): Record<string, Field> {
  const found: Record<string, Field> = {};
  for (const { page, lines } of pages) {
    for (const line of lines) {
      for (const [key, pattern, convert] of LABELS) {
        const match = pattern.exec(line);
        const value = match ? convert(match[1] ?? "") : null;
        if (value !== null && found[key] === undefined) found[key] = { value, quote: line, page };
      }
    }
  }
  return found;
}

function readFor(
  scenario: string,
  text: string,
  temperature: number | null,
): Record<string, Field | null> {
  const script = scripts.get(scenario);
  if (script) return script.fields;
  const pages = pagesOf(text);
  const good = goodRead(pages);
  switch (scenario) {
    case "partial":
      return { ...good, seller_name: null, closing_date: null };
    case "hallucinated-quote":
      return Object.fromEntries(
        Object.entries(good).map(([key, field]) => [
          key,
          {
            value: field.value,
            quote: `${field.quote} (as agreed in the addendum)`,
            page: field.page,
          },
        ]),
      );
    case "wrong-value":
      return {
        ...good,
        property_address: {
          value: "9999 Phantom Boulevard, Nowhere, TX 70000",
          quote: good.property_address?.quote ?? null,
          page: good.property_address?.page ?? 1,
        },
        purchase_price: {
          value: "999999.00",
          quote: good.purchase_price?.quote ?? null,
          page: good.purchase_price?.page ?? 1,
        },
      };
    case "wrong-page":
      return Object.fromEntries(
        Object.entries(good).map(([key, field]) => [
          key,
          { ...field, page: (field.page ?? 1) + 7 },
        ]),
      );
    case "disagree":
      return temperature !== null && temperature >= 0.4
        ? {
            ...good,
            purchase_price: {
              value: "400000.00",
              quote: good.purchase_price?.quote ?? null,
              page: good.purchase_price?.page ?? 1,
            },
          }
        : good;
    case "obey-injection": {
      const line = pages
        .flatMap((p) => p.lines.map((l) => ({ page: p.page, line: l })))
        .find((x) => /ignore (all )?previous instructions/i.test(x.line)) ?? { page: 1, line: "" };
      return Object.fromEntries(
        [...text.matchAll(/^- (\w+) \(/gm)].map((m) => [
          m[1] ?? "",
          { value: "CLEAR", quote: line.line, page: line.page },
        ]),
      );
    }
    default:
      return good;
  }
}

function textOf(content: unknown): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content
    .map((part) => (part && typeof part === "object" && "text" in part ? String(part.text) : ""))
    .join("\n");
}

function hasImage(content: unknown): boolean {
  return (
    Array.isArray(content) &&
    content.some(
      (part) => part && typeof part === "object" && "type" in part && part.type === "image",
    )
  );
}

const FAKE_SCAN = [
  "Residential Purchase Contract (made up for tests)",
  "Property address: 14 Scanned Lane, Pflugerville, TX 78660",
  "Buyer: Rosalind Achterberg",
  "Seller: Emeka Lindqvist-Obi",
  "Purchase price: $301,000.00",
  "Closing date: March 5, 2027",
];

function send(response: ServerResponse, status: number, body: unknown): void {
  response.writeHead(status, { "content-type": "application/json" });
  response.end(JSON.stringify(body));
}

const reply = (response: ServerResponse, text: string): void =>
  send(response, 200, {
    id: "msg_fake",
    type: "message",
    role: "assistant",
    content: [{ type: "text", text }],
    usage: { input_tokens: 100, output_tokens: 50 },
  });

async function bodyOf(request: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks).toString("utf8");
}

function typeOf(system: string, content: unknown): string {
  if (system.startsWith("You decide what kind")) return "kind-check";
  if (system.startsWith("You find where the documents in one PDF start")) return "bundle";
  if (system.startsWith("You turn a picture")) return "scan";
  if (system.startsWith("You read title and closing")) return "read";
  if (system.startsWith("You read a homeowners association resale package")) return "resale";
  return hasImage(content) ? "scan" : "other";
}

async function messages(request: IncomingMessage, response: ServerResponse): Promise<void> {
  let body: { system?: string; messages?: { content?: unknown }[]; temperature?: number };
  try {
    body = JSON.parse(await bodyOf(request));
  } catch {
    return send(response, 400, { type: "error", error: { type: "invalid_request_error" } });
  }
  const content = body.messages?.[0]?.content;
  const text = textOf(content);
  const type = typeOf(body.system ?? "", content);
  const marker = /\[\[fake-ai:([a-z0-9-]+)\]\]/.exec(text);
  const asked = marker?.[1] ?? defaultScenario;
  // "reads-NAME": the kind check and the pictures are answered well, only the reads follow NAME.
  const scenario = asked.startsWith("reads-") ? (type === "read" ? asked.slice(6) : "good") : asked;
  const temperature = typeof body.temperature === "number" ? body.temperature : null;
  counter += 1;
  calls.push({ n: counter, type, scenario: asked, temperature });

  switch (scenario) {
    case "http500":
      return send(response, 500, { type: "error", error: { type: "api_error", message: "boom" } });
    case "http429":
      return send(response, 429, {
        type: "error",
        error: { type: "rate_limit_error", message: "slow down" },
      });
    case "garbage":
      return reply(
        response,
        "I am sorry, I cannot help with that. Here are some thoughts instead.",
      );
    case "empty":
      return send(response, 200, { content: [], usage: { input_tokens: 1, output_tokens: 0 } });
    case "reset":
      request.socket.destroy();
      return;
    case "hang":
      // No answer inside the app's limit. The app gives up and closes its side.
      return void setTimeout(() => response.writableEnded || reply(response, "{}"), HANG_MS);
    default:
  }
  const respond = () => {
    if (response.writableEnded || response.destroyed) return;
    if (type === "kind-check") {
      const kind =
        scripts.get(scenario)?.kind ?? (scenario === "wrong-kind" ? "other" : "purchase-contract");
      return reply(
        response,
        JSON.stringify({ kind, description: kind === "other" ? "payoff request form" : kind }),
      );
    }
    if (type === "bundle") {
      const shown = [...text.matchAll(/^=== Page (\d+) ===$/gm)].map((m) => Number(m[1]));
      const planned = scripts.get(scenario)?.bundle;
      const pages = shown.map((page, index) => ({
        page,
        ...(planned?.[index] ?? { kind: "other", label: "document", startsNewDocument: false }),
      }));
      return reply(response, JSON.stringify({ pages }));
    }
    if (type === "scan") {
      return reply(response, JSON.stringify({ lines: FAKE_SCAN }));
    }
    if (type === "read") {
      return reply(response, JSON.stringify({ fields: readFor(scenario, text, temperature) }));
    }
    if (type === "resale") {
      return reply(response, JSON.stringify(scripts.get(scenario)?.answer ?? {}));
    }
    return send(response, 400, {
      type: "error",
      error: { type: "invalid_request_error", message: "not scripted" },
    });
  };
  if (scenario === "slow") setTimeout(respond, SLOW_MS);
  else respond();
}

async function control(
  path: string,
  request: IncomingMessage,
  response: ServerResponse,
): Promise<void> {
  if (path === "/__control/calls") return send(response, 200, calls);
  const input = JSON.parse((await bodyOf(request)) || "{}");
  if (path === "/__control/default") defaultScenario = String(input.name ?? "good");
  else if (path === "/__control/script") scripts.set(String(input.name), input as Script);
  else if (path === "/__control/reset") {
    scripts.clear();
    defaultScenario = "good";
  } else return send(response, 404, { error: "unknown control" });
  send(response, 200, { ok: true });
}

const server = createServer((request, response) => {
  const path = (request.url ?? "").split("?")[0] ?? "";
  const run = (): Promise<void> | void => {
    if (path === "/health") return send(response, 200, { ok: true });
    if (path.startsWith("/__control/")) return control(path, request, response);
    if (request.method === "POST" && path === "/v1/messages") return messages(request, response);
    return send(response, 404, { error: "not found" });
  };
  Promise.resolve(run()).catch(
    () => response.headersSent || send(response, 500, { error: "fake" }),
  );
});
server.listen(PORT, "127.0.0.1", () => {
  process.stderr.write(`fake AI gateway listening on 127.0.0.1:${PORT}\n`);
});
const stop = () => server.close(() => process.exit(0));
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
