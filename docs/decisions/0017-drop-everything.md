# 0017: Drop everything: one drop zone for the whole stack

Status: accepted

- **Problem:** a person had to type the buyer, seller, price and contacts, then upload documents one at a
  time and pick each document's kind. Nothing flowed from the documents to a file.

## Decisions

- **One drop zone, many PDFs.** New file and every file page take several PDFs at once (at most 12 per drop).
  The browser sends them to the server one after another, each in its own request (`dropDocumentAction`).
  The 4 MB limit (Vercel takes about 4.5 MB a request, see `intake-limits.ts`) is therefore per file, not per
  stack. A file over 4 MB, empty, not a PDF, a Word file or a photo is turned away in the browser and again on
  the server, with the plain "split it or compress it" sentence, before anything is parsed or sent to a model.
  Blob upload is not part of this change.
- **The assistant says what each document is, then the reader for that kind reads it.** `dropDocument`
  (`packages/workflows/src/drop.ts`) asks the existing kind check (`classifyDocumentKind`) once, then reads the
  document three times with the existing field reader for that kind (`processDocument`, which is told not to
  ask the kind a second time). A kind the check does not know, a check that fails, or a PDF held for too many
  scans is kept on the file as "Needs a person" with one fixed sentence, no text is kept, and nothing is
  guessed. The kind found is stored (`docMeta.upload.aiKind`); a wrong kind is a person's to fix with the
  existing upload form, which still lets them choose.
- **HOA packages get a second read.** An HOA statement that has at least three pages and prints "resale
  certificate" or "subdivision information" is also read by the resale reader (twice). The cue is plain text
  matching, never the model's say-so, and it only adds a read.
- **A purchase contract makes the file.** With no file yet, a contract opens one (address, state from the
  address, buyer, seller, price, closing date from what the three reads prove; the lender is not a contract
  field, so it stays unknown). Every value keeps its quote and page, and a value the reads could not prove is
  listed as "Check this" and blocks starting the file, exactly as before. Any other document that arrives
  first is "deferred": nothing is kept, and the browser sends it again once a contract has made the file.
  Names that look like a contract go first, only to avoid that second send; what a document is comes from
  reading it.
- **No contract: the person types the address.** Deferred documents wait with a plain reason. The person types
  the property address only (`openFileFromAddress`), the state comes from the address (or stays "assumed" and
  blocks starting, as before), and the whole stack lands on it. Buyer, seller, price and closing date stay
  unknown for the person to add on the screen that already exists.
- **Requirements tick through the existing engine, and only when a person starts the file.** A document's
  requirement is satisfied by `refreshRequirement`: every value accepted and no review flag open. On a started
  file that happens as each document is read. At intake there is no checklist yet, so the screen shows what
  the checklist will have and says, for each item, "ready, it ticks when the file starts", "read, but N things
  need a person", or "nothing on file for this yet". Starting stays one click on "Confirm and start file":
  the **safer choice**, because a file's state, parties and contract values are what the whole checklist and
  money screens stand on, and a person has always confirmed them first.
- **The payoff requirement is not made from a payoff letter.** The checklist asks for a payoff letter only for
  a file with a payoff lender, and the lender's phone number is the anchor of the money gate's call-back
  check, so it is typed by a person and never taken from a letter. When a payoff letter is on a file with no
  payoff lender, the screen says so in plain words.
- **Contacts are suggested, never saved on their own.** `suggestContacts` names the payoff lender (the payee
  of an accepted payoff letter) and the HOA contact (the managing agent of a read resale package, with the
  email the certificate printed, or else the payee of an HOA statement), each with the quote and page. A
  person confirms with one click (`confirmSuggestion`): the name is taken from the file's own reading, never
  from the browser, an email the document did not print is typed by the person, and the contact is saved as
  that person's entry with an audit line saying where the name came from. No phone number is suggested.
  The readers do not read a title plant or an agent, so those are not suggested.
- **AI spend and modes.** Each document costs one daily-limit unit (`reserveAiUpload`), checked before any
  model call, and a deferred document costs one again when it is sent again. In recorded mode (live AI off) the
  drop zone is not shown and the server refuses with the same "Live AI is off" sentence as every upload.
  Tests use recorded or scripted answers and never the network.
- **Privacy.** A privacy notice (worded for a stack, so it never repeats the single-upload notice on the same page) is shown beside the drop zone. Bytes and pictures live in
  memory for one request, are never stored, and are never logged (ADR 0008). A refused or deferred document
  keeps nothing. Nothing is sent to anyone.

## Not done

Blob upload for files over 4 MB, a background job with progress, reading a title plant or an agent from the
commitment and contract, showing the stored picture of a scan, a button to change the kind the assistant found
(use the upload form), and a way to remove a file that was opened for a stack that was then abandoned.
