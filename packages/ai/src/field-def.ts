export type FieldType = "money" | "date" | "text" | "routing" | "last4" | "choice";

/**
 * One allowed answer of a "choice" field and the ways a document writes it. `blockedBy` is for
 * answers that claim nothing is wrong: if any of these matches the cited page, the answer is
 * not supported, whatever the quote says.
 */
export type FieldChoice = { value: string; pattern: RegExp; blockedBy?: readonly RegExp[] };

export type FieldDef = {
  key: string;
  label: string;
  type: FieldType;
  hint: string;
  /**
   * At least one must match the quote, or the lines just before the quote on its page, so a
   * number quoted from the wrong line is not trusted.
   */
  cues: readonly RegExp[];
  /**
   * Optional and narrow: may match a heading line of the cited page instead. Only for fields
   * whose page heading really names what the value is (never for money or dates).
   */
  headingCues?: readonly RegExp[];
  /** The allowed answers of a "choice" field. */
  choices?: readonly FieldChoice[];
  /**
   * The quote must be one or more complete, consecutive lines of the cited page. A line cut short
   * ("permits: NONE" from "Expired permits: NONE") or lines taken from different places proves
   * nothing. For status claims.
   */
  wholeLines?: boolean;
  /** With wholeLines: a sentence that wraps over page lines may be quoted as one line. */
  wrapped?: boolean;
  /** With wholeLines: one quote line may be the last whole cells of a row ("Label: NO"). */
  cellQuote?: boolean;
  /**
   * For a money value read from a table: the heading of its column. The quote must be the line
   * with the column headings and the one row, and the value must sit under that heading.
   */
  column?: RegExp;
  /** With column: a quote of one amount that is not from a table is read as usual. */
  columnOptional?: boolean;
  /**
   * With column: the label of a row, when the years are the column headings. The quote must be
   * the line of years and that one row. Which year is current is decided with the other fields.
   */
  yearRow?: RegExp;
  /**
   * For a text field: the label that starts the second line of a name printed over two lines,
   * with a line that holds only a name just above it.
   */
  blockLabel?: RegExp;
  /**
   * For a year: forms that name it without saying "tax year", each with the year as group 1.
   * Such a year counts only when no other year is written in these forms on the cited page.
   */
  impliedYear?: readonly RegExp[];
  /**
   * Hold the value when the cited page shows more than one distinct date next to the cue lines
   * (a bill that lists a different pay-by date for each way of paying).
   */
  holdWhenSeveralDates?: boolean;
};
