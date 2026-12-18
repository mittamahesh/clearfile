/** What a button press did, in words a person can read. Never carries an account number. */
export type ActionResult = {
  ok: boolean;
  tone: "success" | "warning" | "error";
  message: string;
};

export const done = (message: string): ActionResult => ({ ok: true, tone: "success", message });
export const refused = (message: string): ActionResult => ({ ok: false, tone: "error", message });
export const noted = (message: string): ActionResult => ({ ok: false, tone: "warning", message });
