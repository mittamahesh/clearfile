"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getActor } from "../lib/actor";
import { requireSession } from "../lib/auth/current";
import { withWorkspace } from "../lib/with-workspace";
import type { StartResult } from "../lib/workspace/new-file-read";
import { removeSample, trySampleFile } from "../lib/workspace/sample-file";

/**
 * The two buttons of the sample file. Each runs as the signed-in person on the workspace and saves
 * it the way every other change is saved. Neither asks a model anything (see trySampleFile).
 */
export type SampleFormState = { ok: boolean; message: string } | null;

async function run(
  command: (
    rt: Parameters<Parameters<typeof withWorkspace>[0]>[0],
    actor: Awaited<ReturnType<typeof getActor>>,
  ) => StartResult | Promise<StartResult>,
): Promise<StartResult> {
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

/** "Try a sample file": opens the made-up file and goes to it. */
export async function trySampleFileAction(): Promise<SampleFormState> {
  const result = await run((rt, actor) => trySampleFile(rt, actor));
  if (result.ok && result.fileId !== undefined) redirect(`/files/${result.fileId}`);
  return { ok: result.ok, message: result.message };
}

/** Removes the sample file with one click and goes back to the list of files. */
export async function removeSampleFileAction(
  _: SampleFormState,
  data: FormData,
): Promise<SampleFormState> {
  const value = data.get("fileId");
  const fileId = typeof value === "string" ? value : "";
  const result = await run((rt, actor) => removeSample(rt, actor, fileId));
  if (result.ok) redirect("/files");
  return result;
}
