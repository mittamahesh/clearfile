import { type ResaleFieldType, resaleField } from "@clearfile/ai";
import { isValidIsoDate, parseMoney } from "@clearfile/rules";

const CERT = "cert.";
const TEXT_LIMIT = 500;

/** What kind of value a path holds, or null when a person cannot enter it. */
export function typeOfPath(path: string): ResaleFieldType | null {
  if (path.startsWith(CERT)) return resaleField(path.slice(CERT.length))?.type ?? null;
  if (path === "insured") return "text";
  if (path === "certificateDate") return "date";
  const [kind, id, field] = path.split(".");
  if (id === undefined || id === "") return null;
  if (kind === "fee") {
    if (field === "amount") return "money";
    return field === "description" || field === "payee" ? "text" : null;
  }
  if (kind === "policy") {
    if (field === "policyNumber") return "text";
    return field === "effective" || field === "expiry" ? "date" : null;
  }
  return kind === "party" && (field === "name" || field === "address") ? "text" : null;
}

const noControl = (text: string): boolean => ![...text].some((ch) => ch < " " || ch === "\u007f");

export type Entry = { ok: true; value: string } | { ok: false; reason: string };

/** Checks what a person typed against the kind of value it is. Nothing is repaired or guessed. */
export function checkEntry(type: ResaleFieldType, raw: string): Entry {
  const text = raw.replace(/\s+/g, " ").trim();
  if (text === "")
    return { ok: false, reason: "Unknown is never zero: enter a value or leave it unknown." };
  if (text.length > TEXT_LIMIT || !noControl(text)) {
    return { ok: false, reason: `Use plain text under ${TEXT_LIMIT} characters.` };
  }
  switch (type) {
    case "money": {
      const cents = parseMoney(text);
      if (!cents.ok) return { ok: false, reason: "Enter an amount like 250.00." };
      const whole = Math.trunc(cents.value / 100);
      return { ok: true, value: `${whole}.${String(cents.value % 100).padStart(2, "0")}` };
    }
    case "date":
      return isValidIsoDate(text)
        ? { ok: true, value: text }
        : { ok: false, reason: "Enter a real date as YYYY-MM-DD." };
    case "yes-no": {
      const answer = text.toLowerCase();
      return answer === "yes" || answer === "no"
        ? { ok: true, value: answer }
        : { ok: false, reason: "Choose yes or no." };
    }
    case "period": {
      const period = text.toLowerCase();
      return ["monthly", "quarterly", "semi-annually", "annually"].includes(period)
        ? { ok: true, value: period }
        : { ok: false, reason: "Choose monthly, quarterly, semi-annually or annually." };
    }
    case "email":
      return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text)
        ? { ok: true, value: text.toLowerCase() }
        : { ok: false, reason: "Enter one email address, like name@example.com." };
    case "phone":
      return text.replace(/\D/g, "").length >= 10
        ? { ok: true, value: text }
        : { ok: false, reason: "Enter a phone number with its area code." };
    case "text":
      return { ok: true, value: text };
  }
}
