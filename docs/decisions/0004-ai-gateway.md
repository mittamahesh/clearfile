# 0004: AI gateway and model transport

Status: accepted

- All model calls go through one small interface, `ModelTransport.complete(request)`, in `packages/ai`. Reading documents, sorting inbound email and drafting messages never talk to a vendor directly, so the model can be swapped and tests can replay recorded answers.
- `createLiveTransport()` is the only code that reads `MODELGATE_API_KEY`, and the gateway address from `AI_BASE_URL` (or `ANTHROPIC_BASE_URL` if that is unset). It speaks the Anthropic Messages API (`POST /v1/messages`, `anthropic-version` header). Errors never contain the key or the address.
- Model ids are set by environment: `AI_MODEL` (default `claude-sonnet-5-5`) and `AI_MODEL_HARD` (default `claude-fable-5-2`) for hard reads. Requests carry a tier (`standard` or `hard`), not a model id.
- The key is sent in the `x-api-key` header by default. Set `AI_AUTH_HEADER=bearer` to send `Authorization: Bearer` instead.
- Tests use `RecordedTransport`, which replays canned answers keyed by a hash of the request and fails loudly if one is missing. Tests never make live calls.

## Live check

One tiny live call was made by hand while building this (a one-line prompt, key and address read from the environment and never shown).

- The gateway path `/v1/messages` exists and answers in the Anthropic Messages error shape (`type: error`, `error.type`, `request_id`).
- The call was rejected with `authentication_error: invalid x-api-key`. So **the header and key format are unverified**: either the key in the builder environment is not the app's gateway key, or the gateway wants a different header. The `AI_AUTH_HEADER=bearer` switch is there for that case.
- The response body shape for a successful call is therefore also unverified. The transport follows the documented Messages API shape (`content[].text`, `usage.input_tokens`, `usage.output_tokens`).
- Next step: the first run of the nightly evaluation against the real app key confirms or corrects this note.
