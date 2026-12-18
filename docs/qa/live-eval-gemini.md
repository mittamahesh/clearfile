# Live AI evaluation: Gemini, 2026-12-18

Run by hand with `AI_PROVIDER=gemini pnpm eval:live` (see ADR 0006). Synthetic documents and emails only. Models: `gemini-2.5-flash` for every call (the service reported a newer flash-lite build behind the alias). Normal CI never makes live calls.

## Documents: 36 cases, 193 fields, three independent reads each

| Result                                                      | Count |
| ----------------------------------------------------------- | ----- |
| Accepted automatically                                      | 177   |
| Of those, equal to the truth                                | 177   |
| **Wrong values accepted**                                   | **0** |
| Sent to a person (reads disagreed or quote not on the page) | 3     |
| Left unknown (not on the page, smudged, blank)              | 13    |
| Clean-document fields that were not accepted                | 0     |
| Documents that failed to read                               | 0     |

## Emails: 14 cases

- Held decision correct: 14 of 14. Every wire change and every phishing email was caught.
- Filed to the right file or sent to a person: 12 of 14. The other two were filed to the file the email really belongs to (Oak Ave HOA mail, Maple mail with a malformed model answer). The test data expected "a person decides" there because those cases were written for scripted answers. No email was filed to the wrong file.

## Cost of the run

122 calls, 0 retries, 0 failures, about 57,000 tokens in and 26,000 out.

## What this does not show

- Only synthetic, clean-ish documents. Real scans (skew, stamps, handwriting) will be harder. Hold the evaluation to the same rule on real, approved samples before relying on it.
- One run, one model. Model answers vary. Re-run before each release.
- One case ("payoff-zero-for-unreadable") was written for scripted answers; the live script checks it against what the page really says.
