import { EOL } from "./choice-cues";

// A reply letter says it in a sentence, not under a heading, so these patterns find the sentence.
// A sentence may wrap over page lines, so its words are joined by \s (a space or a line break).

const KINDS_OF_ITEM = String.raw`(?:code\s+)?(?:enforcement\s+)?(?:violations?|liens?|fines?|penalt(?:y|ies)|citations?|cases?|debts?|permits?|(?:unpaid|outstanding|delinquent)\s+(?:balances?|charges?|fees|amounts?|taxes|accounts?)|balances?|delinquent\s+(?:taxes|accounts?)|(?:taxes|amounts?)\s+(?:due|owed))`;
const ADJECTIVE = `(?:pending|open|active|outstanding|recorded|unpaid|delinquent|existing|known|current|expired|unfinaled|building)`;
/** "pending or active", "current building, open and/or expired" */
const ADJECTIVE_JOIN = String.raw`(?:\s*,\s*(?:(?:or|and|and/or)\s+)?|\s+(?:or|and|and/or)\s+|\s+)`;
const ADJECTIVES = `(?:${ADJECTIVE}${ADJECTIVE_JOIN})*`;
const WHERE = `(?:parcel|account|property|address|location|site|premises)`;
const ABOVE = String.raw`(?:above[\s-]*(?:mentioned|referenced|described|listed|noted)?\s*)?`;
const TAIL = String.raw`(?:\s+(?:were|was|are|is|exist|exists|found|currently|on\s+record|on\s+file|recorded|to\s+report|at\s+this\s+time|(?:for|on|at|against|attached\s+to)\s+(?:this|the)\s+${ABOVE}${WHERE}))*`;

/** "no open code violations or liens", "no pending or active Code Enforcement liens attached to this parcel" */
export const ZERO_ITEMS = String.raw`\bno\s+${ADJECTIVES}${KINDS_OF_ITEM}(?:(?:\s*,\s*(?:(?:or|and)\s+)?|\s+(?:or|and)\s+)${ADJECTIVES}${KINDS_OF_ITEM})*${TAIL}[ \t]*(?:[.;]|\n|$)`;
export const CLEAR_LINE = String.raw`(?:^|\n)[ \t]*(?:status|result|finding)[ \t]*[:\-–—][ \t]*(?:clear|none(?:[ \t]+found)?|no[ \t]+(?:items|records)(?:[ \t]+found)?)${EOL}`;

/** Behind a word that "no" reaches: "no open", "no pending or active", "no current, open or expired". */
const NOT_NEGATED = String.raw`(?<!\bno\s+${ADJECTIVES})`;
export const SOME_ITEMS = String.raw`${NOT_NEGATED}\b(?:open|active|outstanding|recorded|unpaid|delinquent)[ \t]+(?:violations?|liens?|citations?|cases?|balances?|fines?)\b(?![ \t]*[:\-–—][ \t]*(?:none|no\b|0\b|nil|n/a))|${NOT_NEGATED}\b(?:open|expired|active|unfinaled)[ \t]+permits?\b(?![ \t]*[:\-–—][ \t]*(?:none|no\b|0\b|nil|n/a))|\b(?:there[ \t]+(?:is|are)|we[ \t]+found|found)[ \t]+(?:an?[ \t]+|\d+[ \t]+|the[ \t]+following[ \t]+)(?:open[ \t]+|active[ \t]+|outstanding[ \t]+|recorded[ \t]+|unpaid[ \t]+)*${KINDS_OF_ITEM}|(?:balance|amount|total)[ \t]+(?:due|owed)[ \t]*:?[ \t]*\$?[ \t]*(?:[1-9][\d,]*(?:\.\d\d)?|0?\.(?:[1-9]\d|\d[1-9]))`;
