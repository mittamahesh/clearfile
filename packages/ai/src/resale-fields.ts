/** How a certificate answer is written down, and so how it is checked against its quote. */
export type ResaleFieldType = "money" | "date" | "text" | "yes-no" | "period" | "email" | "phone";

export type ResaleFieldDef = {
  key: string;
  label: string;
  type: ResaleFieldType;
  hint: string;
  /** At least one must match the quote, so a value quoted from the wrong line is not trusted. */
  cues: readonly RegExp[];
};

const def = (
  key: string,
  label: string,
  type: ResaleFieldType,
  hint: string,
  ...cues: RegExp[]
): ResaleFieldDef => ({ key, label, type, hint, cues });

const COPY = "Copy it exactly as printed. If it is blank or unclear, return null.";
const BOX =
  'Answer "yes" or "no" only if one box is clearly checked and the other is clearly not. Quote the whole line with both boxes as printed (for example [X] Yes [ ] No). If you cannot tell which box is checked, return null.';

/**
 * The items of the Texas "Subdivision Information, including Resale Certificate" form (TREC
 * 37-5) that Clearfile reads, in the order the form gives them. Items are named by what they
 * ask, not by their letters on the form.
 */
export const RESALE_FIELDS: readonly ResaleFieldDef[] = [
  def(
    "first_refusal",
    "Right of first refusal or other restraint on transfer",
    "yes-no",
    `Whether the property is subject to a right of first refusal or other restraint. ${BOX}`,
    /refusal|restraint/i,
  ),
  def(
    "regular_assessment_amount",
    "Regular assessment",
    "money",
    "The amount of the regular assessment, as a plain decimal like 250.00. Never convert between monthly, quarterly and annual amounts.",
    /regular|assessment|dues/i,
  ),
  def(
    "regular_assessment_period",
    "Regular assessment is charged",
    "period",
    "How often the regular assessment is charged: monthly, quarterly, semi-annually or annually. Return null if it is not printed.",
    /regular|assessment|dues|per |month|quarter|annual|year/i,
  ),
  def(
    "special_assessment",
    "Special assessment",
    "text",
    `Any special assessment due or approved, with its amount and dates as printed, or the printed answer if there is none. ${COPY}`,
    /special/i,
  ),
  def(
    "total_due_unpaid",
    "Total due and unpaid on the property",
    "money",
    "The total of all amounts due and unpaid to the association for the property, as a plain decimal. A printed 0.00 is an answer; a blank is null.",
    /due|unpaid|owed|outstanding|balance/i,
  ),
  def(
    "capital_expenditures",
    "Capital expenditures approved for the current fiscal year",
    "text",
    `The capital expenditures the association approved for the current fiscal year, or the printed answer if none. ${COPY}`,
    /capital/i,
  ),
  def(
    "reserves",
    "Reserves for capital expenditures",
    "text",
    `The amount of reserves for capital expenditures, or the printed answer if none. ${COPY}`,
    /reserve/i,
  ),
  def(
    "unsatisfied_judgments",
    "Unsatisfied judgments against the association",
    "text",
    `The unsatisfied judgments against the association, or the printed answer if none. ${COPY}`,
    /judgment/i,
  ),
  def(
    "pending_suits",
    "Suits pending against the association",
    "text",
    `The suits pending against the association, or the printed answer if none. ${COPY}`,
    /suit|litigation|lawsuit/i,
  ),
  def(
    "known_violations",
    "Known violations of the restrictions",
    "text",
    `The violations of the restrictions the association knows of for the property, or the printed answer if none. ${COPY}`,
    /violation/i,
  ),
  def(
    "governmental_notices",
    "Notices from a governmental body",
    "text",
    `Any written notice of a violation of a law or ordinance received from a governmental body, or the printed answer if none. ${COPY}`,
    /notice|governmental|violation/i,
  ),
  def(
    "transfer_fees_text",
    "Transfer fees, as printed",
    "text",
    `The free text that lists the fees due when the property is sold or transferred. Copy the whole entry as printed. ${COPY}`,
    /transfer|fee|resale|capital/i,
  ),
  def(
    "foreclosure_allowed",
    "Association may foreclose for unpaid assessments",
    "yes-no",
    `Whether the association may foreclose its lien for unpaid assessments. ${BOX}`,
    /foreclos/i,
  ),
  def(
    "agent_name",
    "Managing agent",
    "text",
    `The name of the managing agent or the association's contact. ${COPY}`,
    /agent|manag|contact|name/i,
  ),
  def(
    "agent_address",
    "Managing agent's address",
    "text",
    `The mailing address of the managing agent. ${COPY}`,
    /address|agent|manag|mail/i,
  ),
  def(
    "agent_phone",
    "Managing agent's phone",
    "phone",
    `The phone number of the managing agent. ${COPY}`,
    /phone|tel|call|agent|manag/i,
  ),
  def(
    "agent_email",
    "Managing agent's email",
    "email",
    `The email address of the managing agent. ${COPY}`,
    /e-?mail|agent|manag|contact/i,
  ),
  def(
    "signer_name",
    "Who signed the certificate",
    "text",
    `The printed name of the person who signed. Never use a name that is only typed in a signature font unless it is printed beside the signature. ${COPY}`,
    /sign|name|by|agent|print/i,
  ),
  def(
    "signature_date",
    "Date signed",
    "date",
    "The date next to the signature, as YYYY-MM-DD. Return null if it is blank.",
    /date|signed|sign/i,
  ),
];

export const RESALE_FIELD_KEYS: readonly string[] = RESALE_FIELDS.map((entry) => entry.key);

export function resaleField(key: string): ResaleFieldDef | undefined {
  return RESALE_FIELDS.find((entry) => entry.key === key);
}
