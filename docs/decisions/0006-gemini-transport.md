# 0006: Gemini as a second live model option

Status: accepted

- The gateway in ADR 0004 can be out of credit with its own providers, and a live model must not be a single point of failure. `createGeminiTransport()` in `packages/ai` is a second implementation of the same `ModelTransport` interface. Reading, sorting and drafting do not change.
- It is chosen only when `AI_MODE=live` and `AI_PROVIDER=gemini` and `GEMINI_API_KEY` is set. Anything else keeps the old behaviour: the gateway when `MODELGATE_API_KEY` is set, otherwise recorded answers.
- The key travels in the `x-goog-api-key` header, never in the address. Errors never contain the key. `GEMINI_API_KEY` is read only by this transport.
- Models: `GEMINI_MODEL` (default `gemini-2.5-flash`) for normal reads and `GEMINI_MODEL_HARD` (default `gemini-2.5-pro`) for hard ones.
- A cut-off answer (`MAX_TOKENS`) or an empty one is an error, never a result, so half a JSON object cannot look like a read. The three-read agreement and the quote-on-the-cited-page checks are model-independent and still decide what is accepted.
- Data handling: only synthetic data may go to a model today. Before real client files do, check the Gemini plan's terms (a paid plan that does not train on inputs) and get the title company's approval.
- Tests never make live calls. The live check below is done by hand.
