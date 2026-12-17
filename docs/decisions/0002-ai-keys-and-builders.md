# 0002: Keys for the app, accounts for the builders

Status: accepted

- **The app's AI** (reading documents, drafting, requirement checks) calls the model through the gateway using `MODELGATE_API_KEY`. The key lives only in the app's server environment (`.env` locally, a secret on the host). It is never committed.
- **The builders** (the Lead, builder and review agents of the software factory) run on the owner's Claude account, using the Sonnet and Fable models. They are not given the app's key.
- **Tests** use recorded AI responses. Only the nightly AI evaluation and demo runs call the live model.
- **Why:** a leaked or overspent app key must not be reachable from agents that run code all day, and the build speed must not depend on the app's budget.
