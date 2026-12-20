# 0020: A PDF that holds several documents

Status: accepted

- **Problem:** a real 13-page PDF (insurance certificates, a directory form, a welcome letter, a certificate
  twice) dropped as one file was refused with "We could not check what kind of document this is". The kind check
  gets the whole PDF and is meant for one document.
- **Why the check failed, as far as we can tell offline.** Nothing is recorded from the live service, so the
  cause could not be proven. What is ours: the kind check allowed the model only 200 tokens to answer and sent
  every line of every page. A thinking model (Gemini 2.5) spends its thinking out of the same budget, and a
  longer prompt makes it think longer, so a long or mixed PDF ends with "ran out of room". That is the most
  likely cause and is reproduced with a simulated service in `kind-check-failures.test.ts` (labelled as a
  simulation). Fixes: the answer budget is 1024 tokens, and the check reads only the start of each page (40
  lines, 200 characters each, 30,000 characters in all) so its input never grows with the PDF.
- **The message says what happened.** The transports now tell a cut-off answer, a timeout and a request the
  service calls too big (413) from other failures (`ModelTransportError.code`). The check says `too-long`,
  `cut-off`, `timed-out`, `not-understood` or `service`, and each has its own sentence (`uncheckedMessage`).
  The old sentence is kept for a service error.
- **Bundles are offered, never split silently.** Every PDF of two or more pages (text layer only; a PDF with
  scanned pages is read as one document, as before) is looked at once by `planBundle`: blank pages and pages
  that exactly repeat an earlier page (spacing and case ignored) are noise and left out; the assistant sees the
  first six lines of each remaining page and says what kind it is and whether it starts a new document; code
  groups the pages. A page the model says continues a document never starts a new one (a resale package is a
  certificate with attachments of other kinds). A page that prints the Texas certificate's title or form number
  is taken as that certificate whatever the model says. Two or more parts (at most 8) are offered back with
  nothing read: "This PDF looks like 3 documents: ACORD insurance certificate (pp 1-2), welcome letter (p 3),
  HOA certificate (pp 4-6). Read them?" One click ("Read the 3 documents") reads them; "Read as one document"
  keeps the PDF whole. A failed look, or one document, just reads the PDF as one document.
- **Reading a bundle.** The browser sends the same file again with the page groups. The server checks them
  against the PDF (every page in the PDF, in at most one group) and trusts nothing else from the browser: each
  group is then classified by its own type check and read by the reader for its kind (an HOA certificate also by
  the resale reader). Each is kept on the file as "name (pp 1-2)" with pages renumbered from 1.
- **AI spend counts per part.** The look costs one daily attempt. Reading then counts one attempt for each part
  (the first rides on the attempt the request already counted), checked before that part's first model call; a
  part the limit stops is said so and not read. A part that finds no file to land on (no purchase contract yet)
  waits and is sent again once a part made the file, or once a person types the address, counting again as a
  deferred document always did.
- **Size.** PDFs over 4 MB are refused as before, before anything is parsed.
- **Not done:** bundles with scanned pages, a person editing where the parts split, and keeping the offer after
  the page is closed (the file is sent again with the choice, never stored).
