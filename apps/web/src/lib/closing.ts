/**
 * The closing date of a file nobody has settled yet (it is never a real day). The workflows
 * package makes the same date; a test keeps the two equal. It lives here so browser code can
 * recognise it without loading the workflows.
 */
export const UNKNOWN_CLOSING = "2099-12-31";
