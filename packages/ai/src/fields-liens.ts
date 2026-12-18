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
import type { FieldDef } from "./fields";
import { ASSESSOR, MUNICIPAL_RESPONSE } from "./fields-offices";

// The combined lien search report: one heading and one status for each thing searched. The two
// other kinds, a city or county office reply and an assessor record, are in fields-offices.ts.

const UTILITIES = String.raw`(?:utilit(?:y|ies)|water(?:[ \t]*[/&][ \t]*|[ \t]+and[ \t]+)sewer)(?:[ \t]+(?:accounts?|bills?|charges?))?(?:[ \t]*\([^)\n]{1,30}\))?`;
const PERMITS = String.raw`(?:building[ \t]+)?permits?`;
const CODE = String.raw`code[ \t]+(?:enforcement|compliance)`;
const SPECIAL = String.raw`special[ \t]+assessments?(?:[ \t]+(?:districts?|liens?))?`;
const PRIOR = String.raw`(?:prior[ \t]+years?['’]?[ \t]+(?:property[ \t]+)?(?:taxes|tax)(?:[ \t]+(?:owed|due|delinquent|outstanding))?(?![ \t]+(?:owed|due|delinquent|outstanding))|prior[ \t]+years?[ \t]+delinquen(?:t|cy)(?:[ \t]+taxes)?|(?:taxes|tax)[ \t]+owed[ \t]+(?:for|from)[ \t]+prior[ \t]+years?)`;

const SOME_MONEY = String.raw`\$[ \t]*[1-9][\d,]*(?:\.\d\d)?`;
const NO_MONEY = String.raw`\$[ \t]*0(?:\.00)?`;

const LIEN_REPORT: readonly FieldDef[] = [
  field("property_address", "Property address", "text", "The property address as printed.", [
    /address|property|situs|location/i,
  ]),
  field("parcel_id", "Parcel ID", "text", "The parcel id as printed.", [
    /parcel|folio|\bapn\b|\bpin\b/i,
  ]),
  field("as_of_date", "Report date", "date", "The date the search is current as of.", [
    /as of|report date|search date|effective|dated?|through/i,
  ]),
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
    `Whether any taxes are owed for years before the current one. Answer exactly one of: yes, no. ${STATUS_HINT}`,
    [/prior|previous|delinquen/i],
    {
      wholeLines: true,
      choices: withConflicts(
        [
          choice("yes", under(PRIOR, "owed|due|status", `yes|owed|delinquent|${SOME_MONEY}`)),
          safe("no", under(PRIOR, "owed|due|status", `no|none|nil|${NO_MONEY}`)),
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
    `Whether the property has open or expired permits. Answer exactly one of: no-open-permits, open-or-expired-permits. ${STATUS_HINT}`,
    [/permit/i],
    {
      wholeLines: true,
      choices: withConflicts(
        [
          safe(
            "no-open-permits",
            under(
              PERMITS,
              "status|open[ \\t]+permits?",
              String.raw`none(?:[ \t]+(?:found|on[ \t]+record|open))?|no[ \t]+(?:open|active|expired|unfinaled)(?:[ \t]+(?:or|and)[ \t]+(?:open|active|expired|unfinaled))*[ \t]+permits?(?:[ \t]+(?:found|on[ \t]+record))?`,
            ),
          ),
          choice(
            "open-or-expired-permits",
            under(
              PERMITS,
              "status|open[ \\t]+permits?",
              String.raw`(?:open|expired|active|unfinaled)(?:[ \t]+(?:or|and)[ \t]+(?:open|expired|active|unfinaled))*(?:[ \t]+permits?)?(?:[ \t]+(?:found|on[ \t]+record|exist(?:s)?))?|yes|[1-9]\d*`,
            ),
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
    `Whether code enforcement shows a violation or lien. Answer exactly one of: none, violation-or-lien. A line that only says there is no active lien does not say there are no violations. ${STATUS_HINT}`,
    [/code/i],
    {
      wholeLines: true,
      choices: withConflicts(
        [
          safe(
            "none",
            under(
              CODE,
              "status",
              String.raw`none(?:[ \t]+(?:found|on[ \t]+record))?|no[ \t]+(?:open[ \t]+|active[ \t]+)?violations?(?:[ \t]+(?:or|and)[ \t]+(?:active[ \t]+)?liens?)?(?:[ \t]+(?:found|on[ \t]+record))?`,
            ),
          ),
          choice(
            "violation-or-lien",
            new RegExp(
              `${under(CODE, "status|violations?|open[ \\t]+violations?|active[ \\t]+liens?", String.raw`violation|(?:open[ \t]+)?violations?[ \t]+(?:found|exist(?:s)?|on[ \t]+record|open|cited)|open[ \t]+violations?[ \t]+(?:found|exist(?:s)?|on[ \t]+record|cited)|(?:active[ \t]+)?liens?[ \t]+(?:found|recorded|on[ \t]+record|exists?)|open[ \t]+cases?|notice[ \t]+of[ \t]+violation|yes|[1-9]\d*`).source}|(?:^|\\n)[ \\t]*active[ \\t]+liens?[ \\t]*[:\\-–—][ \\t]*yes\\b`,
              "i",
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
    `Whether any special assessment applies. Answer exactly one of: none, present. ${STATUS_HINT}`,
    [/special|assessment/i],
    {
      wholeLines: true,
      choices: withConflicts(
        [
          safe(
            "none",
            under(
              SPECIAL,
              "status",
              String.raw`none(?:[ \t]+(?:found|on[ \t]+record))?|no[ \t]+(?:special[ \t]+)?assessments?(?:[ \t]+(?:found|on[ \t]+record))?|${NO_MONEY}`,
            ),
          ),
          choice(
            "present",
            under(
              SPECIAL,
              "status",
              String.raw`present|yes|active|assessments?[ \t]+(?:found|exist(?:s)?|on[ \t]+record)|${SOME_MONEY}`,
            ),
          ),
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
