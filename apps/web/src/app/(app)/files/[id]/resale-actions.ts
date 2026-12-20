"use server";

import { revalidatePath } from "next/cache";
import { getActor } from "../../../../lib/actor";
import { requireSession, signedInEmail } from "../../../../lib/auth/current";
import { intakeSizeProblem } from "../../../../lib/intake-limits";
import { withWorkspace } from "../../../../lib/with-workspace";
import type { ActionResult } from "../../../../lib/workspace/commands";
import {
  enterResaleEntry,
  readSampleResale,
  uploadResalePackage,
} from "../../../../lib/workspace/resale-commands";
import { RESALE_TOO_BIG_MESSAGE } from "../../../../lib/workspace/resale-rules";

/**
 * The forms of the "Resale package" screen. Each runs as the signed-in person on a fresh copy of the
 * saved office (a live workspace saves it with compare-and-swap, or refuses with a plain sentence if
 * someone saved first). The workflow checks the person's role again.
 */
export type ResaleFormState = ActionResult | null;

const text = (data: FormData, key: string): string => {
  const value = data.get(key);
  return typeof value === "string" ? value.slice(0, 2000) : "";
};

async function run(
  command: (
    rt: Parameters<Parameters<typeof withWorkspace>[0]>[0],
    actor: Awaited<ReturnType<typeof getActor>>,
  ) => ActionResult | Promise<ActionResult>,
): Promise<ActionResult> {
  await requireSession();
  let unreachable = false;
  const result = await withWorkspace(async (rt) => command(rt, await getActor(rt)), {
    onConflict: (message) => ({ ok: false, message }),
    onUnavailable: (message) => {
      unreachable = true;
      return { ok: false, message };
    },
  });
  if (!unreachable) revalidatePath("/", "layout");
  return result;
}

/** A person uploads a resale package PDF on a file. The bytes stay in this request. */
export async function uploadResaleAction(
  _: ResaleFormState,
  data: FormData,
): Promise<ResaleFormState> {
  const person = await signedInEmail();
  const file = data.get("file");
  const chosen = file instanceof File ? file : null;
  // Checked before the bytes are read, so an oversized body never costs memory or a model call.
  if (chosen !== null && intakeSizeProblem(chosen.size) !== null) {
    return { ok: false, message: RESALE_TOO_BIG_MESSAGE };
  }
  const bytes = chosen === null ? new Uint8Array(0) : new Uint8Array(await chosen.arrayBuffer());
  const fileId = text(data, "fileId");
  return run((rt, actor) =>
    uploadResalePackage(rt, actor, { fileId, fileName: chosen?.name ?? "", bytes, person }),
  );
}

/** The demo reads its made-up package, so there is something to see without a model. */
export async function readSampleResaleAction(
  _: ResaleFormState,
  data: FormData,
): Promise<ResaleFormState> {
  const fileId = text(data, "fileId");
  return run((rt, actor) => readSampleResale(rt, actor, fileId));
}

/** A person enters or corrects one value of the package, with a note. */
export async function enterResaleValueAction(
  _: ResaleFormState,
  data: FormData,
): Promise<ResaleFormState> {
  const input = {
    fileId: text(data, "fileId"),
    path: text(data, "path"),
    value: text(data, "value"),
    note: text(data, "note"),
  };
  return run((rt, actor) => enterResaleEntry(rt, actor, input));
}
