# 0019: Text layers with their letters spaced apart

Status: accepted

- **Problem:** a real Texas "Subdivision Information, including Resale Certificate" (TREC 37-5) has a text
  layer where letters are separated by irregular spaces ("S u b d ivis io n In fo rm a t io n", "TREC NO. 3 7 - 5").
  The resale cue (plain words) never matched, so the resale reader did not run, and a model's clean quotes
  were not found on the cited page, so most values were not accepted.
- **Decision: compare with the spacing removed, but only where it is needed and only for characters.**
  `packages/ai/src/spaced-text.ts` squashes text (NFKC, plain quotes, case folded, every space and invisible
  character removed). A page counts as letter-spaced only when its words are mostly one or two letters
  (`looksLetterSpaced`). On such a page `quoteOnPage` also accepts a quote whose characters appear, in order,
  on the page once spacing is ignored (a quote of fewer than 4 characters never does). A plain page is still
  matched exactly as before, so a quote cannot gain a match by having a space moved.
- **Nothing else got looser.** "A value is accepted only if all reads agree and the quote is on the cited page"
  is unchanged: the quote must still carry a cue for the field and prove the value (`supports`). On a spaced
  page, text and email values are compared without spacing, digits a space split are put back together, and a
  checkbox is read from the quote's own boxes and the capitalised words Yes and No (`readCheckbox(quote,
  { spaced: true })`), never from the model's opinion. A quote not on the page is rejected, spaced page or not
  (property tests).
- **Display:** a candidate matched only by ignoring spacing keeps the page's own text for the quote
  (`Candidate.onPage`), shown as "The page prints it spaced apart" so a person can compare.
- **Resale cue:** the cue ignores spacing too. Three pages or more that print "resale certificate" or
  "subdivision information", or two pages or more that print the form number "TREC NO. 37-5" (the form itself),
  add the second read. It is plain-text matching and only adds a read.
- **Not done:** a date written in spaced letters ("J a n u a r y 5") and a how-often word ("M o n t h ly") in a
  spaced quote still wait for a person; a clean quote of them works. Reading a spaced page from its picture
  is not done.
