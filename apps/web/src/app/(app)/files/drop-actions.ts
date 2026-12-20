"use server";

import { revalidatePath } from "next/cache";
import { getActor } from "../../../lib/actor";
import { signedInEmail } from "../../../lib/auth/current";
import { intakeSizeProblem } from "../../../lib/intake-limits";
import { withWorkspace } from "../../../lib/with-workspace";
import type { ActionResult } from "../../../lib/workspace/commands";
import {
  confirmContactNow,
  dropPdf,
  openFileFromAddressNow,
} from "../../../lib/workspace/drop-commands";
import { DROP_TOO_BIG_MESSAGE } from "../../../lib/workspace/drop-plan";
import type { DropResult } from "../../../lib/workspace/drop-run";

const text = (data: FormData, key: string): string => {
  const value = data.get(key);
  return typeof value === "string" ? value.slice(0, 400) : "";
};

const failed = (message: string) => ({ ok: false, message });

/**
 * One document of a dropped stack. The browser sends the files one after another, each in its own
 * request, so the size limit is per file. The bytes stay in this request (docs/decisions/0008) and
 * are never written anywhere.
 */
export async function dropDocumentAction(data: FormData): Promise<DropResult> {
  // Sign-in is checked first, so a request with no session is turned away before its file is read.
  const person = await signedInEmail();
  const file = data.get("file");
  const chosen = file instanceof File ? file : null;
  // Checked before the bytes are read, so an oversized body never costs memory or a model call.
  if (chosen !== null && intakeSizeProblem(chosen.size) !== null) {
    return { status: "refused", message: DROP_TOO_BIG_MESSAGE };
  }
  const bytes = chosen === null ? new Uint8Array(0) : new Uint8Array(await chosen.arrayBuffer());
  const fileId = text(data, "fileId");
  const result = await withWorkspace<DropResult>(
    async (rt) =>
      dropPdf(rt, await getActor(rt), {
        fileId: fileId === "" ? null : fileId,
        fileName: chosen?.name ?? "",
        bytes,
        person,
        choice: text(data, "choice"),
      }),
    {
      onConflict: (message) => ({ status: "refused", message }),
      onUnavailable: (message) => ({ status: "refused", message }),
    },
  );
  // No revalidatePath here: it would redraw the page after every file of the stack. The drop zone
  // refreshes the page once, when the whole stack is done.
  return result;
}

/** No contract in the stack: a person types the address and the rest of the stack lands on it. */
export async function openFileFromAddressAction(
  data: FormData,
): Promise<ActionResult & { fileId?: string }> {
  await signedInEmail();
  const result = await withWorkspace<ActionResult & { fileId?: string }>(
    async (rt) => openFileFromAddressNow(rt, await getActor(rt), text(data, "address")),
    { onConflict: failed, onUnavailable: failed },
  );
  revalidatePath("/", "layout");
  return result;
}

/** One click on a contact a document named: it is saved as the signed-in person's entry. */
export async function confirmContactAction(
  _: ActionResult | null,
  data: FormData,
): Promise<ActionResult> {
  await signedInEmail();
  const result = await withWorkspace<ActionResult>(
    async (rt) =>
      confirmContactNow(rt, await getActor(rt), {
        fileId: text(data, "fileId"),
        key: text(data, "key"),
        email: text(data, "email"),
      }),
    { onConflict: failed, onUnavailable: failed },
  );
  revalidatePath("/", "layout");
  return result;
}
