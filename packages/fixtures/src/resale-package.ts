// A made-up HOA resale package, for tests and the demo. Every name, address, number and date here
// is invented: "Sample Ridge Homeowners Association", "Example Management LLC", example.com.
// It is built as pages of printed lines, the shape the PDF reader gives, so a test can make a real
// PDF from it. `resalePackageAnswer` is what a careful reader would answer for it, with each quote
// copied from a printed line. Nothing here is a copy of any real form or document.

export type ResalePackageOptions = {
  /** The date printed beside the signature. Default 2026-12-01. */
  signedOn?: string;
  /** When each of the three made-up policies ends. */
  generalLiabilityExpires?: string;
  propertyExpires?: string;
  umbrellaExpires?: string;
  /** Where the budget page says to send payments. Default is a second, different address. */
  budgetRemitTo?: string;
  /** Print the insurance certificate a second time at the end, like a copy slipped in twice. */
  duplicateInsurance?: boolean;
  /** Add the balance sheet and a governmental notice, so every attachment is in the package. */
  complete?: boolean;
  /** The property the package is about. Default is {@link SAMPLE_PROPERTY}. */
  property?: string;
  /** What the form says about a special assessment. Default is "None approved". */
  specialAssessment?: string;
  /** Lines put at the top of page 1 (a test marker for the scripted gateway). */
  firstPageLines?: readonly string[];
};

export type ResalePackagePart = {
  kind: string;
  title: string;
  firstPage: number;
  lastPage: number;
};

export type ResalePackage = { pages: string[][]; parts: ResalePackagePart[] };

export const SAMPLE_PROPERTY = "24 Sample Ridge Court, Anytown, TX 75000";
export const SAMPLE_ASSOCIATION = "Sample Ridge Homeowners Association";
export const SAMPLE_MANAGER = "Example Management LLC";
export const SAMPLE_MANAGER_ADDRESS = "100 Example Way, Anytown, TX 75000";
export const SAMPLE_PAYMENT_ADDRESS = "PO Box 4410, Anytown, TX 75000";
export const SAMPLE_OTHER_PAYMENT_ADDRESS = "3300 Placeholder Plaza, Suite 9, Anytown, TX 75001";
export const SAMPLE_OTHER_MANAGER = "Placeholder Property Services";

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

/** 2026-12-01 as "December 1, 2026". */
function longDate(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return `${MONTHS[(m ?? 1) - 1]} ${d}, ${y}`;
}

/** 2026-12-01 as "12/01/2026". */
function usDate(iso: string): string {
  const [y, m, d] = iso.split("-");
  return `${m}/${d}/${y}`;
}

const dollars = (whole: string): string => `$${Number(whole).toLocaleString("en-US")}`;

type PolicySpec = {
  code: string;
  name: string;
  number: string;
  effective: string;
  expiry: string;
  limits: [label: string, whole: string][];
};

function policies(options: ResalePackageOptions): PolicySpec[] {
  return [
    {
      code: "general-liability",
      name: "Commercial General Liability",
      number: "GL-0001234",
      effective: "2026-01-01",
      expiry: options.generalLiabilityExpires ?? "2027-01-01",
      limits: [
        ["Each occurrence", "1000000"],
        ["General aggregate", "2000000"],
      ],
    },
    {
      code: "property",
      name: "Commercial Property",
      number: "PR-0005678",
      effective: "2025-07-01",
      expiry: options.propertyExpires ?? "2026-06-30",
      limits: [["Building limit", "3500000"]],
    },
    {
      code: "umbrella",
      name: "Umbrella Liability",
      number: "UM-0009900",
      effective: "2026-01-01",
      expiry: options.umbrellaExpires ?? "2027-03-15",
      limits: [["Each occurrence", "5000000"]],
    },
  ];
}

function insurancePages(options: ResalePackageOptions): string[][] {
  const rows = policies(options).flatMap((policy) => [
    `${policy.name}   Policy ${policy.number}   Effective ${usDate(policy.effective)}   Expires ${usDate(policy.expiry)}`,
    ...policy.limits.map(([label, whole]) => `${label}   ${dollars(whole)}`),
  ]);
  return [
    [
      "CERTIFICATE OF LIABILITY INSURANCE",
      `Date issued: ${usDate(options.signedOn ?? "2026-12-01")}`,
      `Insured: ${SAMPLE_ASSOCIATION}`,
      "Producer: Example Insurance Agency",
      ...rows,
    ],
    [
      "Certificate of liability insurance, page 2",
      "Certificate holder: the title company and the buyer",
      "Cancellation: notice is given to the holder as the policies provide",
    ],
  ];
}

/** The printed form: its items, on two pages, in the order the form gives them. */
function certificatePages(options: ResalePackageOptions): string[][] {
  const signed = longDate(options.signedOn ?? "2026-12-01");
  return [
    [
      "Subdivision Information, including Resale Certificate",
      "(a made-up sample for tests, not a real form)",
      `Association: ${SAMPLE_ASSOCIATION}`,
      `Property: ${options.property ?? SAMPLE_PROPERTY}`,
      "Right of first refusal or other restraint on transfer: [ ] Yes [X] No",
      "Regular assessment: $250.00 per quarter",
      `Special assessment: ${options.specialAssessment ?? "None approved"}`,
      "Total due and unpaid on the Property: $1,250.00",
      "Capital expenditures approved for the current fiscal year: $18,000.00 for roof repairs",
      "Reserves for capital expenditures: $64,500.00",
      "Unsatisfied judgments against the Association: None",
      "Suits pending against the Association: One suit about a drainage easement, case 2026-CV-0099",
      "Known violations of the restrictions: None",
      "Notice of violation from a governmental body: None received",
      "Transfer fees:",
      `$250.00 transfer fee payable to ${SAMPLE_MANAGER}`,
      `$75.00 resale certificate fee payable to ${SAMPLE_ASSOCIATION}`,
      "$50.00 key card fee",
      `Make payable to: ${SAMPLE_ASSOCIATION}, ${SAMPLE_PAYMENT_ADDRESS}`,
    ],
    [
      "Subdivision Information, including Resale Certificate, page 2",
      "The Association may foreclose its lien for unpaid assessments: [X] Yes [ ] No",
      `Managing agent: ${SAMPLE_MANAGER}`,
      `Agent address: ${SAMPLE_MANAGER_ADDRESS}`,
      "Agent phone: (555) 010-0142",
      "Agent email: resale@example.com",
      "Signed by: Dana Sample, Authorized Agent",
      `Date signed: ${signed}`,
    ],
  ];
}

/** The package: transmittal, the form, the attachments, and optionally a copy of the insurance. */
export function buildResalePackage(options: ResalePackageOptions = {}): ResalePackage {
  const pages: string[][] = [];
  const parts: ResalePackagePart[] = [];
  const add = (kind: string, title: string, added: string[][]): void => {
    parts.push({ kind, title, firstPage: pages.length + 1, lastPage: pages.length + added.length });
    pages.push(...added);
  };
  pages.push([
    ...(options.firstPageLines ?? []),
    `Resale package for ${options.property ?? SAMPLE_PROPERTY}`,
    "Prepared for the title company (made up for tests)",
  ]);
  add(
    "resale-certificate",
    "Subdivision Information, including Resale Certificate",
    certificatePages(options),
  );
  add("restrictions", "Declaration of Covenants, Conditions and Restrictions", [
    [
      "Declaration of Covenants, Conditions and Restrictions",
      `${SAMPLE_ASSOCIATION}, a made-up association`,
      "Article 1: Every owner is a member of the Association.",
    ],
  ]);
  add("bylaws", `Bylaws of ${SAMPLE_ASSOCIATION}`, [
    [`Bylaws of ${SAMPLE_ASSOCIATION}`, "Article 1: The board has five directors."],
  ]);
  add("rules", "Rules and Regulations", [
    ["Rules and Regulations", "Trash bins are kept out of sight except on collection day."],
  ]);
  const remit = options.budgetRemitTo ?? `${SAMPLE_ASSOCIATION}, ${SAMPLE_OTHER_PAYMENT_ADDRESS}`;
  add("budget", "Annual Budget for fiscal year 2027", [
    [
      "Annual Budget for fiscal year 2027",
      "Income from assessments: $120,000.00",
      `Managed by: ${SAMPLE_OTHER_MANAGER}`,
      `Remit payments to: ${remit}`,
    ],
  ]);
  if (options.complete === true) {
    add("balance-sheet", "Balance Sheet as of November 30, 2026", [
      ["Balance Sheet as of November 30, 2026", "Operating account: $41,200.00"],
    ]);
    add("governmental-notices", "Notice of Violation from the City", [
      [
        "Notice of Violation from the City",
        "Notice about a fence on a common lot, made up for tests.",
      ],
    ]);
  }
  add("insurance-certificate", "CERTIFICATE OF LIABILITY INSURANCE", insurancePages(options));
  if (options.duplicateInsurance === true) {
    add("insurance-certificate", "CERTIFICATE OF LIABILITY INSURANCE", insurancePages(options));
  }
  return { pages, parts };
}

// ----- What a careful reader answers, copied from the printed lines -----

type Answer = { value: string | null; quote: string | null; page: number | null };
const NONE: Answer = { value: null, quote: null, page: null };

type Hit = { line: string; page: number };

function finder(pages: string[][]): (pattern: RegExp, nth?: number) => Hit | null {
  const hits = pages.flatMap((lines, index) => lines.map((line) => ({ line, page: index + 1 })));
  return (pattern, nth = 0) => hits.filter((hit) => pattern.test(hit.line))[nth] ?? null;
}

const isoOf = (text: string): string | null => {
  const named = /([A-Z][a-z]+) (\d{1,2}), (\d{4})/.exec(text);
  const month = named ? MONTHS.indexOf(named[1] ?? "") + 1 : 0;
  if (named && month > 0) {
    return `${named[3]}-${String(month).padStart(2, "0")}-${(named[2] ?? "").padStart(2, "0")}`;
  }
  const us = /(\d{2})\/(\d{2})\/(\d{4})/.exec(text);
  return us ? `${us[3]}-${us[1]}-${us[2]}` : null;
};

const after = (line: string, label: string): string =>
  line.slice(line.indexOf(label) + label.length).trim();

/** The answer a careful model gives for a package built here. Plain JSON, ready to send back as text. */
export function resalePackageAnswer(
  fixture: ResalePackage,
  options: ResalePackageOptions = {},
): unknown {
  const find = finder(fixture.pages);
  const text = (pattern: RegExp, label: string): Answer => {
    const hit = find(pattern);
    return hit ? { value: after(hit.line, label), quote: hit.line, page: hit.page } : NONE;
  };
  const money = (pattern: RegExp): Answer => {
    const hit = find(pattern);
    const amount = hit ? /\$([\d,]+(?:\.\d{2})?)/.exec(hit.line)?.[1] : undefined;
    return hit && amount
      ? { value: amount.replaceAll(",", ""), quote: hit.line, page: hit.page }
      : NONE;
  };
  const box = (pattern: RegExp): Answer => {
    const hit = find(pattern);
    if (!hit) return NONE;
    const value = /\[X\] Yes/.test(hit.line) ? "yes" : /\[X\] No/.test(hit.line) ? "no" : null;
    return { value, quote: hit.line, page: hit.page };
  };
  const wholeLine = (pattern: RegExp, label: string): Answer => text(pattern, label);
  const signed = find(/^Date signed:/);
  const regular = find(/^Regular assessment:/);

  const certificate: Record<string, Answer> = {
    first_refusal: box(/^Right of first refusal/),
    regular_assessment_amount: money(/^Regular assessment:/),
    regular_assessment_period: regular
      ? { value: "quarterly", quote: regular.line, page: regular.page }
      : NONE,
    special_assessment: wholeLine(/^Special assessment:/, "Special assessment:"),
    total_due_unpaid: money(/^Total due and unpaid/),
    capital_expenditures: wholeLine(/^Capital expenditures/, "current fiscal year:"),
    reserves: wholeLine(/^Reserves for capital/, "capital expenditures:"),
    unsatisfied_judgments: wholeLine(/^Unsatisfied judgments/, "Association:"),
    pending_suits: wholeLine(/^Suits pending/, "Association:"),
    known_violations: wholeLine(/^Known violations/, "restrictions:"),
    governmental_notices: wholeLine(
      /^Notice of violation from a governmental/,
      "governmental body:",
    ),
    transfer_fees_text: (() => {
      const start = find(/^Transfer fees:/);
      const lines = start ? (fixture.pages[start.page - 1] ?? []) : [];
      const from = start ? lines.indexOf(start.line) : -1;
      const quoted = from < 0 ? [] : lines.slice(from, from + 4);
      return start ? { value: quoted.join(" "), quote: quoted.join("\n"), page: start.page } : NONE;
    })(),
    foreclosure_allowed: box(/^The Association may foreclose/),
    agent_name: wholeLine(/^Managing agent:/, "Managing agent:"),
    agent_address: wholeLine(/^Agent address:/, "Agent address:"),
    agent_phone: wholeLine(/^Agent phone:/, "Agent phone:"),
    agent_email: wholeLine(/^Agent email:/, "Agent email:"),
    signer_name: (() => {
      const hit = find(/^Signed by:/);
      return hit
        ? {
            value: after(hit.line, "Signed by:").split(",")[0] ?? null,
            quote: hit.line,
            page: hit.page,
          }
        : NONE;
    })(),
    signature_date: signed
      ? { value: isoOf(signed.line), quote: signed.line, page: signed.page }
      : NONE,
  };

  const fees = [
    /^\$250\.00 transfer fee/,
    /^\$75\.00 resale certificate fee/,
    /^\$50\.00 key card fee/,
  ].map((pattern) => {
    const hit = find(pattern);
    if (!hit) return { amount: NONE, description: NONE, payee: NONE };
    const [, amount, rest] = /^\$([\d,.]+) (.*)$/.exec(hit.line) ?? [];
    const payeeAt = (rest ?? "").indexOf(" payable to ");
    const description = payeeAt < 0 ? rest : (rest ?? "").slice(0, payeeAt);
    const payee = payeeAt < 0 ? null : (rest ?? "").slice(payeeAt + " payable to ".length);
    return {
      amount: { value: amount ?? null, quote: hit.line, page: hit.page },
      description: { value: description ?? null, quote: hit.line, page: hit.page },
      payee: {
        value: payee,
        quote: payee === null ? null : hit.line,
        page: payee === null ? null : hit.page,
      },
    };
  });

  const policyAnswers = policies(options).map((policy) => {
    const row = find(new RegExp(`Policy ${policy.number}`));
    const answer = (value: string): Answer =>
      row ? { value, quote: row.line, page: row.page } : NONE;
    return {
      type: policy.code,
      policyNumber: answer(policy.number),
      effective: answer(policy.effective),
      expiry: answer(policy.expiry),
      limits: policy.limits.map(([label, whole]) => {
        const hit = find(new RegExp(`^${label}   ${dollars(whole).replace("$", "\\$")}`));
        return {
          label,
          amount: hit ? { value: `${whole}.00`, quote: hit.line, page: hit.page } : NONE,
        };
      }),
    };
  });

  const insured = find(/^Insured:/);
  const issued = find(/^Date issued:/);
  const remit = [find(/^Make payable to:/), find(/^Remit payments to:/)].flatMap((hit) => {
    if (!hit) return [];
    const [name, ...rest] = after(hit.line, ":").split(", ");
    return [
      {
        role: "remit-to",
        name: { value: name ?? null, quote: hit.line, page: hit.page },
        address: { value: rest.join(", "), quote: hit.line, page: hit.page },
      },
    ];
  });
  const managers = [find(/^Managing agent:/), find(/^Managed by:/)].flatMap((hit) => {
    if (!hit) return [];
    const label = hit.line.startsWith("Managing agent:") ? "Managing agent:" : "Managed by:";
    return [
      {
        role: "manager",
        name: { value: after(hit.line, label), quote: hit.line, page: hit.page },
        address: NONE,
      },
    ];
  });

  return {
    documents: fixture.parts.map((part) => ({
      kind: part.kind,
      title: part.title,
      titleQuote: part.title,
      titlePage: part.firstPage,
      firstPage: part.firstPage,
      lastPage: part.lastPage,
    })),
    certificate,
    fees,
    insured: insured
      ? { value: after(insured.line, "Insured:"), quote: insured.line, page: insured.page }
      : NONE,
    certificateDate: issued
      ? { value: isoOf(issued.line), quote: issued.line, page: issued.page }
      : NONE,
    policies: policyAnswers,
    parties: [...remit, ...managers],
  };
}
