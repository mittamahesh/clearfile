export { withRecipientPolicy } from "./guard";
export {
  ANYONE,
  hasControlCharacter,
  NOT_AN_ADDRESS,
  type ParsedAddress,
  parseAddress,
  parseAllowlist,
  parseRecipient,
  type RecipientCheck,
  type RecipientPolicy,
} from "./recipient";
export { createResendProvider, RESEND_URL, type ResendOptions } from "./resend";
export type { MailMessage, MailProvider, MailResult } from "./types";
