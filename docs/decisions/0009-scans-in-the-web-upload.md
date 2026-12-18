# 0009: Scanned pages, the type check and the new kinds in the web upload

Status: accepted

This joins three pieces that were merged separately: scanned pages (ADR 0008, scanned pages), the document-type check, and the lien search, city or county reply and assessor kinds. It replaces the rule in ADR 0008 (uploaded documents) that a scan goes to a person and no model is called.

## Scans in the web flow

- **Live mode only.** In recorded mode nothing changes: an upload is refused with "Live AI is off" before anything is parsed.
- **What counts as a scan.** A page with fewer than 25 characters of text (`pdfToPages`, ADR 0007). Other pages of the same PDF keep their own text.
- **What happens.** Each scanned page is drawn as a PNG (`renderPageToPng`), sent to `transcribeScan` (two independent transcriptions, `[UNSURE]` where they differ), and the transcript takes the place of the page's lines. The pages are marked `source: "scan"` when the document is read, so `readDocument` never auto-accepts a value quoted from them: it becomes "needs a person" and keeps the value, quote and page as one-click candidates. The review screen marks a scanned page and says to check it against the original.
- **Limits.** At most 10 scanned pages per upload (`MAX_SCAN_PAGES`), on top of the 25 MB and 60 page limits. That is 20 model calls at most for transcription, four at a time, plus one type check and three reads.
- **Fail closed.** More than 10 scanned pages, a page that cannot be drawn, a page either transcription fails on, a model error, or any other exception: the PDF stays on the file as "Needs a person" with one fixed plain sentence, a queue item is raised for the processor, no text is kept (one empty page per page), no model reads it, and nothing is thrown to the person. One failed page gives up on the whole document, because a reading with a page missing can look complete when it is not. Library and model messages are never shown.
- **Not kept.** PDF bytes and PNG bytes live in memory for one request. They are never stored, put in a cookie, cache, queue or audit trail, and never logged. What is kept is the same as for a text PDF: the lines per page (here the transcribed lines), and the values, quotes and page numbers.
- **A picture leaves the machine.** In live mode a picture of each scanned page is sent to the outside AI service (the gateway or Gemini), as the text of other pages already was. The upload form says so next to the control: "In live mode the text of this file is sent to an outside AI service to be read. For scanned pages, a picture of the page is sent too." Only synthetic documents may be used until the plan terms in ADR 0006 are checked.
- **Confirming a value.** The picture is not stored, so a person confirms a value from a scan against their own copy of the PDF. Showing the stored picture next to the transcript would need a decision on storing images.
- **Known limit.** The gateway transport refuses a picture over 5 MB (ADR 0008, scanned pages). A dense photographic scan can pass that at 1600 pixels wide. It then fails closed with the same plain sentence. A smaller `maxWidthPx` or a JPEG path would fix it if a real file needs it.

## The type check

- The web upload turns on `readDocument`'s `checkKind`. The model is first asked what the document is. If it is not the kind the person chose, no read runs and every field is unknown. If the check itself fails, the result is the same, because a document whose kind is not confirmed is not read.
- The document stays on the file as "Needs a person" with a plain sentence ("This looks like a different kind of document than you chose, so nothing was read. Choose the right kind and upload again.", or, when the check failed, that the kind could not be checked), a queue item is raised, and no text is kept. The sentence is fixed, not the model's words, so a document cannot put text on the screen through the check. The person sees it as a refusal.
- The check runs on the transcript for a scan, so a wrong kind is caught after the pictures are read.
- One extra standard-tier call per upload. Recorded demos and every other caller of `processDocument` do not check (the option is off by default).

## The three new kinds

- `lien-search-report`, `municipal-search-response` and `assessor-record` are now in core's `DocumentKind`, so a stored document keeps its kind instead of becoming `other`. The change is additive: nothing else in core reads those names. `aiKindOf` detects them, the file page names them ("Lien search report", "City or county reply", "Assessor record") and treats them as readable, and the upload list offers them in plain words ("City or county reply (permits, code, utilities)").
- **Choice values.** The reader's answers for choice fields ("no-open-permits") are for code. `choice-labels.ts` in the web app has the words a person reads ("No open permits"), keyed by field, and a test fails if a choice field gains an answer with no words. An answer with no words is still shown, spaced out, never hidden. A person resolving a choice picks one of the listed answers (radio buttons in plain words) and `resolveField` refuses any other text.
- A person's choice for these kinds goes through the same review screen, note and audit trail as every other value.

## Environment

- `AI_BASE_URL` is the ModelGate gateway address (a placeholder in the repo; never a real one). Model names on that gateway use dots (`AI_MODEL=claude-sonnet-5.5`, `AI_MODEL_HARD=claude-fable-5.1`). The built-in defaults (`claude-sonnet-5-5`, `claude-fable-5-2`) are the names on the direct Anthropic API and are unchanged.
- `@napi-rs/canvas` is a dependency of `apps/web` (pinned to the version in `packages/docs`) and is in `serverExternalPackages` with `pdfjs-dist`, so Node loads the native module itself and it resolves from the app that runs it.

## Tests and what is not verified

- No live calls. The unit tests use a scripted stand-in that tells apart a type check, a picture transcription and a read. The real renderer runs in the tests. The browser tests use the live-mode server with a made-up key and an address that nothing listens on (`GEMINI_BASE_URL`), so even there nothing leaves the machine: a scan is drawn, the transcription call fails, and the file stays with a person.
- Not verified without a live model: that real models transcribe a real scan well, return the JSON shapes, and mark unreadable characters with `?`; and how long ten scanned pages take (each model call has a 90 second limit, so a worst case upload can run for minutes inside one request). A human must try a real scan, with synthetic data, before real documents are used.
- Not done: a background job and progress for long scans, showing the picture on the review screen, a per-person upload limit.
