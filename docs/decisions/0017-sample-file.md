# 0017: A sample file, made up and read from recorded answers

Status: accepted

- **Problem:** a new office opens to an empty app, so nobody sees what the work looks like.
- **What it is.** "Try a sample file" (on the empty Files screen, and under Settings) opens one made-up
  resale purchase in the current office: a purchase contract, a title commitment (one exception, one
  requirement), a lien search report (one open mortgage, taxes and the rest clear), an assessor record,
  a tax bill, a mortgage payoff letter, a payoff wire sheet, and an HOA resale package. Every name,
  address and number is invented (example.test mail, 555 phone numbers, made-up accounts). Nothing was
  copied from a real document.
- **The documents are real text-layer PDFs, made the same way every time.** The lines live in
  `packages/fixtures/src/sample-file.ts`, built for a "today" (the closing is nine days later, which is
  what makes a requirement late). `apps/web/src/lib/workspace/sample-pdf.ts` prints them with `pdf-lib`
  (no clock, no producer stamp, plain ASCII) and the app reads them back with the same PDF reader an
  upload uses, so the quotes the answers carry are the lines that reader prints. No PDF is committed;
  `pdf-lib` is now a dependency of `apps/web`, not only a dev dependency. All eight are under 200 KB
  together (a test checks it).
- **Recorded answers, whatever the AI mode.** `createSampleFile` (`packages/workflows/src/sample-file.ts`)
  builds its own `RecordedTransport` and runs the existing steps: `addUploadedPdf`, `processDocument`
  (three reads, each quote checked on its page), `startFile`, `readResale` (two reads). The workspace's
  own model is never called, `reserveAiUpload` is never called, so it is free, deterministic, and never
  counts toward the daily AI limit, in recorded mode and in live mode. This does not touch the upload
  or intake code paths.
- **What it shows.** The payoff letter is $5,517.46 above the order's $198,400.00 estimate. The resale
  package has a balance of $1,250.00 against a $250.00 quarterly assessment, a special assessment, a
  transfer fee, and two different payment addresses and managers. The HOA payoff and status letter is
  overdue. The wire sheet names an account ending 2058 where the earlier verified wire ended 7316, so
  the money gate holds the release until a person phones the number on file (the sheet prints another
  number). The earlier verified wire is set the way the demo seed sets Maple's: it is history, not read.
- **Marked and removable.** The sample file is known by its order number (`SAMPLE-0001`): nothing else
  can have it, and no new field was added to the file or the saved workspace. The file page, the list of
  files and Settings label it "Sample file (synthetic)". One click ("Remove the sample file") takes the
  file and everything it brought out of the office: this needed `delete` on the store's repositories
  (`packages/core/src/store.ts`), which only `removeSampleFile` uses, and which refuses any file that is
  not the sample. The audit trail is never edited: `sample.created` and `sample.removed` are on it.
- **One at a time.** Pressing the button again opens the same file. After a removal it can be made again.
- **Who.** Anyone who may start a file and upload a document (processor, closer, manager). A client link
  is refused in plain words.
- **Not done:** more than one sample (for example a refinance), a sample that follows the office's state,
  and a guided tour on top of it.
