import {
  CURRENT_YEAR,
  choice,
  field,
  OPEN_PERMITS_LINE,
  OPEN_VIOLATIONS_LINE,
  STATUS_HINT,
  safe,
  taxRow,
  under,
  withConflicts,
} from "./choice-cues";
import { either, inRow, underRow } from "./choice-rows";
import type { FieldDef } from "./fields";
import { ASSESSOR, MUNICIPAL_RESPONSE } from "./fields-offices";

// The combined lien search report: one heading and one status for each thing searched. The two
// other kinds, a city or county office reply and an assessor record, are in fields-offices.ts.

const UTILITIES = String.raw`(?:utilit(?:y|ies)|water(?:[ \t]*[/&][ \t]*|[ \t]+and[ \t]+)sewer)(?:[ \t]+(?:accounts?|bills?|charges?))?(?:[ \t]*\([^)\n]{1,30}\))?`;
const PERMITS = String.raw`(?:building[ \t]+)?permit(?:s|ting)?`;
/** "open / expired", "open or expired", "open and/or expired" */
const OR = String.raw`(?:[ \t]*/[ \t]*|[ \t]+(?:or|and|and/or)[ \t]+)`;
const NO_PERMITS = String.raw`none(?:[ \t]+(?:found|on[ \t]+record|open))?|no[ \t]+(?:open|active|expired|unfinaled)(?:${OR}(?:open|active|expired|unfinaled))*[ \t]+permits?(?:[ \t]+(?:found|on[ \t]+record))?`;
const SOME_PERMITS = String.raw`(?:open|expired|active|unfinaled)(?:${OR}(?:open|expired|active|unfinaled))*(?:[ \t]+permits?)?(?:[ \t]+(?:found|on[ \t]+record|exist(?:s)?))?|yes|[1-9]\d*`;
const CODE = String.raw`code[ \t]+(?:enforcement|compliance)`;
const SPECIAL = String.raw`special[ \t]+assessments?(?:[ \t]+(?:districts?|liens?))?`;
const PRIOR = String.raw`(?:(?:taxes|tax)[ \t]+(?:owed|owned)[ \t]+prior(?:[ \t]+years?)?|prior[ \t]+years?['’]?[ \t]+(?:property[ \t]+)?(?:taxes|tax)(?:[ \t]+(?:owed|due|delinquent|outstanding))?(?![ \t]+(?:owed|due|delinquent|outstanding))|prior[ \t]+years?[ \t]+delinquen(?:t|cy)(?:[ \t]+taxes)?|(?:taxes|tax)[ \t]+owed[ \t]+(?:for|from)[ \t]+prior[ \t]+years?)`;

const SOME_MONEY = String.raw`\$[ \t]*[1-9][\d,]*(?:\.\d\d)?`;
const NO_MONEY = String.raw`\$[ \t]*0(?:\.00)?`;

const AS_OF_HINT =
  "The date the search is current as of. It may be labelled Report Date, Search Date, Date Prepared, Effective Date, As Of, Good Through or Dated. Copy a date only if it is printed; return null if the page has none.";
const AS_OF_CUES = [
  /as of|report date|search date|date prepared|prepared|effective|good through|through|dated?/i,
];

/** The status under its heading: on its line, or in the row under a heading that ends in a colon. */
const statusOf = (heading: string, rowLabel: string, label: string, status: string): RegExp =>
  either(under(heading, label, status), underRow(heading, rowLabel, status));

const CODE_NONE = String.raw`none(?:[ \t]+(?:found|on[ \t]+record))?|no[ \t]+(?:open[ \t]+|active[ \t]+)?violations?(?:[ \t]+(?:or|and)[ \t]+(?:active[ \t]+)?liens?)?(?:[ \t]+(?:found|on[ \t]+record))?|no[ \t]+code[ \t]+(?:enforcement|compliance)[ \t]+(?:issues?|violations?|cases?)(?:${OR}(?:issues?|violations?|liens?|cases?))*(?:[ \t]+(?:discovered|found|identified|on[ \t]+record))*`;
const CODE_FOUND = String.raw`violation|(?:open[ \t]+)?violations?[ \t]+(?:found|exist(?:s)?|on[ \t]+record|open|cited)|open[ \t]+violations?[ \t]+(?:found|exist(?:s)?|on[ \t]+record|cited)|(?:code[ \t]+(?:enforcement|compliance)[ \t]+)?(?:issues?|violations?)[ \t]+(?:found|discovered|identified|noted|exist(?:s)?)|(?:active[ \t]+)?liens?[ \t]+(?:found|recorded|on[ \t]+record|exists?)|open[ \t]+cases?|notice[ \t]+of[ \t]+violation|yes|[1-9]\d*`;
const SPECIAL_NONE = String.raw`none(?:[ \t]+(?:found|on[ \t]+record))?|no[ \t]+(?:special[ \t]+)?assessments?(?:[ \t]+(?:found|on[ \t]+record|discovered|identified|at[ \t]+this[ \t]+time))*|${NO_MONEY}`;
const SPECIAL_SOME = String.raw`present|yes|active|assessments?[ \t]+(?:found|exist(?:s)?|on[ \t]+record)|${SOME_MONEY}`;

/** Under its own heading, or as a cell of a longer line ("Taxes Owned Prior: NO"). */
const priorRow = (status: string): RegExp =>
  either(under(PRIOR, "owed|due|status", status), inRow(PRIOR, "owed|due|status", status));

const LIEN_REPORT: readonly FieldDef[] = [
  field("property_address", "Property address", "text", "The property address as printed.", [
    /address|property|situs|location/i,
  ]),
  field("parcel_id", "Parcel ID", "text", "The parcel id as printed.", [
    /parcel|folio|\bapn\b|\bpin\b/i,
  ]),
  field("as_of_date", "Report date", "date", AS_OF_HINT, AS_OF_CUES),
  CURRENT_YEAR,
  field(
    "tax_status_current_year",
    "Property taxes, current year",
    "choice",
    "Whether the property taxes of the current tax year are paid, unpaid or delinquent. Answer exactly one of: paid, unpaid, delinquent. Quote the one line (or the table heading line and that one row) of the current tax year, as whole lines. Return null if the page does not clearly say.",
    [/tax/i],
    {
      wholeLines: true,
      choices: [
        safe("paid", taxRow(String.raw`paid(?:[ \t]+in[ \t]+full)?`)),
        choice("unpaid", taxRow(String.raw`unpaid|not[ \t]+paid|open|due`)),
        choice("delinquent", taxRow(String.raw`delinquent|past[ \t]+due`)),
      ],
    },
  ),
  field(
    "prior_years_taxes_owed",
    "Taxes owed for prior years",
    "choice",
    `Whether any taxes are owed for years before the current one. Answer exactly one of: yes, no. ${STATUS_HINT} The label may read Prior Year Taxes Owed, Taxes Owed Prior or Taxes Owned Prior, and may be one cell of a longer row that also shows the current year: quote that whole line, or only the cell that starts with the label. Read the answer only from the text after that label.`,
    [/prior|previous|delinquen/i],
    {
      wholeLines: true,
      cellQuote: true,
      choices: withConflicts(
        [
          choice("yes", priorRow(`yes|owed|delinquent|${SOME_MONEY}`)),
          safe("no", priorRow(`no|none|nil|${NO_MONEY}`)),
        ],
        ["no"],
      ),
    },
  ),
  field(
    "utility_status",
    "Utilities",
    "choice",
    `Whether the utility charges are paid, unpaid or outstanding. Answer exactly one of: paid, unpaid, outstanding. ${STATUS_HINT}`,
    [/utilit|water|sewer/i],
    {
      wholeLines: true,
      choices: withConflicts(
        [
          safe(
            "paid",
            under(
              UTILITIES,
              "status",
              String.raw`paid(?:[ \t]+in[ \t]+full)?|current|no[ \t]+balance(?:[ \t]+due)?`,
            ),
          ),
          choice(
            "unpaid",
            under(UTILITIES, "status", String.raw`unpaid|not[ \t]+paid|balance[ \t]+due|due`),
          ),
          choice(
            "outstanding",
            under(
              UTILITIES,
              "status",
              String.raw`outstanding(?:[ \t]+balance)?|past[ \t]+due|delinquent|in[ \t]+arrears`,
            ),
          ),
        ],
        ["paid"],
      ),
    },
  ),
  field(
    "permit_status",
    "Permits",
    "choice",
    `Whether the property has open or expired permits. Answer exactly one of: no-open-permits, open-or-expired-permits. ${STATUS_HINT} If the heading ends in a colon and the status is a row on the next line, quote both lines.`,
    [/permit/i],
    {
      wholeLines: true,
      choices: withConflicts(
        [
          safe(
            "no-open-permits",
            statusOf(PERMITS, "permits?", "status|open[ \\t]+permits?", NO_PERMITS),
          ),
          choice(
            "open-or-expired-permits",
            statusOf(PERMITS, "permits?", "status|open[ \\t]+permits?", SOME_PERMITS),
          ),
        ],
        ["no-open-permits"],
        [OPEN_PERMITS_LINE],
      ),
    },
  ),
  field(
    "code_enforcement_status",
    "Code enforcement",
    "choice",
    `Whether code enforcement shows a violation or lien. Answer exactly one of: none, violation-or-lien. A line that only says there is no active lien does not say there are no violations. ${STATUS_HINT} If the heading ends in a colon and the status is a row on the next line, quote both lines.`,
    [/code/i],
    {
      wholeLines: true,
      choices: withConflicts(
        [
          safe("none", statusOf(CODE, "code", "status", CODE_NONE)),
          choice(
            "violation-or-lien",
            either(
              statusOf(
                CODE,
                "code",
                "status|violations?|open[ \\t]+violations?|active[ \\t]+liens?",
                CODE_FOUND,
              ),
              /(?:^|\n)[ \t]*active[ \t]+liens?[ \t]*[:\-–—][ \t]*yes\b/i,
            ),
          ),
        ],
        ["none"],
        [OPEN_VIOLATIONS_LINE],
      ),
    },
  ),
  field(
    "special_assessment_status",
    "Special assessments",
    "choice",
    `Whether any special assessment applies. Answer exactly one of: none, present. ${STATUS_HINT} If the heading ends in a colon (it may follow a short row label on the same line) and the status is on the next line, quote both lines.`,
    [/special|assessment/i],
    {
      wholeLines: true,
      choices: withConflicts(
        [
          safe("none", statusOf(SPECIAL, "special", "status", SPECIAL_NONE)),
          choice("present", statusOf(SPECIAL, "special", "status", SPECIAL_SOME)),
        ],
        ["none"],
      ),
    },
  ),
];

export const LIEN_KIND_FIELDS = {
  "lien-search-report": LIEN_REPORT,
  "municipal-search-response": MUNICIPAL_RESPONSE,
  "assessor-record": ASSESSOR,
} as const;
