# User acceptance test: 2026-12-18

Tested by hand in the browser against a production build (`next start`), as the three demo people (Pat the processor, Cleo the closer, Max the manager), on desktop and a 390 px phone. All data is synthetic. AI ran on recorded answers.

## Results

| #   | Scenario                                                                                                                                              | Result |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| 1   | Money gate opens with the changed First Bank wire held: 3 of 7 checks pass, account ending 4417 differs from verified 9082                            | Pass   |
| 2   | Call-back to a number that is not on file is refused and shows as Failed                                                                              | Pass   |
| 3   | Call-back to the number on file counts: 4 of 7 pass                                                                                                   | Pass   |
| 4   | Verifying the new instructions after the call: 6 of 7 pass                                                                                            | Pass   |
| 5   | Pat (processor) asks for the release; Pat cannot approve it (button disabled with the reason)                                                         | Pass   |
| 6   | Cleo approves (1 of 2), Max approves (2 of 2): 7 of 7 pass                                                                                            | Pass   |
| 7   | Authorise release writes an audit decision and says funds are sent by the bank portal; nothing is sent                                                | Pass   |
| 8   | 48 Oak Ave: sign-off is disabled while recording fees are $6.00 over the 10% limit                                                                    | Pass   |
| 9   | Add the $6.00 credit: blocker clears, three-day clock does not restart, Today count drops                                                             | Pass   |
| 10  | Pat (processor) tries to sign off: refused, "A processor cannot sign off a settlement"                                                                | Pass   |
| 11  | Cleo (closer) signs off: records who and when, "Nothing was sent and no money moved"                                                                  | Pass   |
| 12  | Verify audit chain after all actions: intact, 58 events                                                                                               | Pass   |
| 13  | Client status link: real link opens; other file, longer expiry, changed or missing signature, garbage and the old fixed-secret forgery all return 404 | Pass   |
| 14  | Client page shows no account numbers, payoff amounts, routing numbers or staff-only items                                                             | Pass   |
| 15  | Phone layout (390 px) for Today and Money gate: no sideways scroll, tab bar visible, buttons usable                                                   | Pass   |

## Defects found and fixed

1. **Held wire still on Today after it was verified and authorised.** The inbox's hold on the wire-change email was never closed. Verifying the new instructions now closes it. Covered by the demo-story test.
2. **Confusing counts on Today.** The "Needs you" tile counts items for the acting person's role (2) while the list showed everyone's (10) under the same name. The list is now headed "Open for the team".

## Known minor issues, not fixed

- On the Money gate screen the "Ready" tile also counts releases that are already authorised.
- Demo state lives in server memory and resets on restart.
- Recorded AI answers only: live AI is not verified (gateway address for the key is still needed).
- The money rules have not been reviewed by a practising closer.
