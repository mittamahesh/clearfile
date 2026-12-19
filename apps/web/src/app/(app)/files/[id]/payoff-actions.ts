"use server";

import { revalidatePath } from "next/cache";
import { getActor } from "../../../../lib/actor";
import { requireSession } from "../../../../lib/auth/current";
import { isLiveMode } from "../../../../lib/live-mode";
import { withWorkspace } from "../../../../lib/with-workspace";
import { accountFingerprintKey } from "../../../../lib/workspace/account-key";
import {
  acceptRead,
  instructionsFromForm,
  lenderFromForm,
  type PayoffState,
  saveAmount,
  saveInstructions,
  saveLender,
} from "../../../../lib/workspace/payoff-commands";

/**
 * The "Payoff and payment details" forms. Each one runs as the signed-in person, on a fresh copy of
 * the saved office, and the role is checked again here in the workflow (a closer or a manager).
 * Nothing in a form post is kept except what the workflow saves: the account number is cut to its
 * last four digits, with a keyed fingerprint of the whole number, before anything is written, and nothing here logs or returns what was typed.
 * A demo workspace has none of this: its files come with their payoff details.
 */

const NOT_LIVE: NonNullable<PayoffState> = {
  ok: false,
  message: "Payoff details are entered in a live workspace.",
  problems: {},
};

const text = (data: FormData, key: string): string => {
  const value = data.get(key);
  return typeof value === "string" ? value.slice(0, 400) : "";
};

async function run(
  data: FormData,
  work: (
    rt: Parameters<typeof saveLender>[0],
    actor: Parameters<typeof saveLender>[1],
    fileId: string,
  ) => NonNullable<PayoffState>,
): Promise<PayoffState> {
  await requireSession();
  if (!isLiveMode()) return NOT_LIVE;
  const fileId = text(data, "fileId");
  const result = await withWorkspace<NonNullable<PayoffState>>(
    async (rt) => work(rt, await getActor(rt), fileId),
    { onConflict: (message) => ({ ok: false, message, problems: {} }) },
  );
  revalidatePath("/", "layout");
  return result;
}

export async function savePayoffLenderAction(_: PayoffState, data: FormData): Promise<PayoffState> {
  const read = (key: string) => text(data, key);
  return run(data, (rt, actor, id) => saveLender(rt, actor, id, lenderFromForm(read)));
}

export async function savePayoffAmountAction(_: PayoffState, data: FormData): Promise<PayoffState> {
  return run(data, (rt, actor, id) => saveAmount(rt, actor, id, text(data, "amount")));
}

export async function savePaymentInstructionsAction(
  _: PayoffState,
  data: FormData,
): Promise<PayoffState> {
  const read = (key: string) => text(data, key);
  return run(data, (rt, actor, id) =>
    saveInstructions(rt, actor, id, instructionsFromForm(read), accountFingerprintKey()),
  );
}

export async function acceptReadInstructionsAction(
  _: PayoffState,
  data: FormData,
): Promise<PayoffState> {
  return run(data, (rt, actor, id) => acceptRead(rt, actor, id));
}
