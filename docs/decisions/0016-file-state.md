# 0016: A file's state comes from its address, and an unknown state is never made up

Status: accepted

- **Problem:** every new file was saved with state `TX`, so a Washington file ran with the Texas
  title company model instead of the escrow model (`practiceModelForState`).

## Decisions

- **The file's state is its own.** `TitleFile.state` and `statePracticeModel` are set when the file
  opens, and the checklist, the closing attendees text, the client status page and the money screens
  all read them from the file. Nothing reads the office's home state after that.
- **Typed files:** "Type the details" has a required State box (the 50 states and DC, kept in
  `packages/rules/src/us-states.ts` so the browser form and the server use one list). It fills
  itself from an address that ends `, ST 12345` or `, ST` until the person picks one, and starts on
  the office's home state (`OFFICE_HOME_STATE`, `TX`) only when none can be read. The server checks
  the code again.
- **Contract reads:** the state follows the accepted `property_address` (read, or typed by a
  person on the review screen), while it has not been chosen by a person.
- **Unknown is never a state.** If the address gives none, the file keeps the home state but is
  marked `stateSource: "assumed"`. The file page and the intake review say "State not found in the
  address: set to TX. Change it." and offer a way to change it (`changeFileState`: `file:advance`,
  audit `file.state-changed`, practice model worked out again). A file in that state cannot start
  until a person confirms or changes it.
- **Fixed once started.** The state can be changed only while the file is at intake, before the
  checklist is built for it (requirements are never deleted). Files made before `stateSource`
  existed have none, and are treated as settled, so the demo and its fixtures stay `TX`.
- **Only the codes are in `packages/rules`.** The state list is pure data with no dependencies, which
  lets the browser form import it. It needs the same review as the rest of that package.
