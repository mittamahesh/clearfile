"use server";

import { revalidatePath } from "next/cache";
import { getActor } from "../../../../lib/actor";
import { requireSession } from "../../../../lib/auth/current";
import { isLiveMode } from "../../../../lib/live-mode";
import { withWorkspace } from "../../../../lib/with-workspace";
import { type ContactState, saveContact } from "../../../../lib/workspace/contact-commands";

/**
 * The "Contacts" form of a file. It runs as the signed-in person on a fresh copy of the saved
 * office; the workflow checks the role again. A demo has contacts already, so it refuses there.
 */
const text = (data: FormData, key: string): string => {
  const value = data.get(key);
  return typeof value === "string" ? value.slice(0, 400) : "";
};

export async function saveContactAction(_: ContactState, data: FormData): Promise<ContactState> {
  await requireSession();
  if (!isLiveMode()) {
    return { ok: false, message: "Contacts are entered in a live workspace.", problems: {} };
  }
  const result = await withWorkspace<NonNullable<ContactState>>(
    async (rt) =>
      saveContact(rt, await getActor(rt), text(data, "fileId"), {
        key: text(data, "key"),
        name: text(data, "name"),
        email: text(data, "email"),
      }),
    { onConflict: (message) => ({ ok: false, message, problems: {} }) },
  );
  revalidatePath("/", "layout");
  return result;
}
