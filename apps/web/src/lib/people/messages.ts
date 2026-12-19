/** What a person reads when the People section says no or yes. Plain words, no jargon. */
export const PEOPLE_MESSAGES = {
  notLive: "People are managed in a live workspace only.",
  managersOnly: "Only a manager can add, remove or change people.",
  badName: "Enter a name of up to 100 characters.",
  badEmail: "Enter a work email address, such as name@example.com.",
  badRole: "Choose a role: processor, closer or manager.",
  setUpByAdmin:
    "That person is set up by your administrator, so they can only be changed in the server settings.",
  alreadyHere: "Someone with that email is already here.",
  gone: "That person is not on the list any more. Reload the page.",
  removeSelf: "You cannot remove yourself. Ask another manager to do it.",
  roleSelf: "You cannot change your own role. Ask another manager to do it.",
  lastManager: "There must always be at least one manager. Make someone else a manager first.",
  passwordFromAdmin:
    "Your password is set by your administrator. Ask them to change it in the server settings.",
  currentWrong: "Your current password is not right.",
  tooManyTries: "Too many tries. Wait a few minutes and try again.",
  passwordShort: "Your new password needs at least 12 characters.",
  passwordLong: "That password is too long. Use 1,000 characters or fewer.",
  passwordSame: "Choose a password that is different from your current one.",
  passwordMismatch: "The two new passwords do not match.",
  notRecorded: "It could not be written to the audit trail. Tell your administrator.",
  notSaved: "That could not be saved. Nothing was changed. Try again in a moment.",
} as const;
