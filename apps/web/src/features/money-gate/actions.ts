"use server";

import type { DemoRuntime } from "@clearfile/workflows";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { actingAs } from "../../lib/acting-person";
import { ACTOR_COOKIE, type ActingRole, parseActingRole } from "../../lib/acting-user";
import { getActor } from "../../lib/actor";
import { assertActAsAllowed, getActingRole } from "../../lib/auth/current";
import { resolveFileId } from "../../lib/file-resolve";
import { withWorkspace } from "../../lib/with-workspace";
import { addCredit } from "./credit-command";
import {
  approveAsActor,
  askForRelease,
  authoriseRelease,
  recordCall,
  verifyInstructions,
} from "./gate-commands";
import { signOff } from "./signoff-command";
import { type ActionResult, refused } from "./types";

const field = (data: FormData, name: string): string => {
  const value = data.get(name);
  return typeof value === "string" ? value : "";
};

/** Who is acting: the signed-in person's role, or (sign-in off, the local demo) the cookie's. */
const actingRole = (): Promise<ActingRole> => getActingRole();

function refresh(): void {
  revalidatePath("/money");
  revalidatePath("/files/[id]/settlement", "page");
}

type Command = (rt: DemoRuntime, role: ActingRole, fileId: string, data: FormData) => ActionResult;

/**
 * Looks up the file and the person acting, runs one command, saves what it changed (a live
 * workspace; a lost race answers with a plain sentence and keeps none of it), and refreshes the
 * screens.
 */
async function run(data: FormData, command: Command): Promise<ActionResult> {
  const role = await actingRole();
  const result = await withWorkspace(
    async (rt) => {
      const fileId = resolveFileId(rt.ctx, field(data, "fileId"));
      return fileId === null
        ? refused("That file could not be found.")
        : command(actingAs(rt, await getActor(rt)), role, fileId, data);
    },
    { onConflict: (message) => refused(message) },
  );
  refresh();
  return result;
}

export async function recordCallAction(_: ActionResult | null, data: FormData) {
  return run(data, (rt, role, id, d) =>
    recordCall(rt, role, id, field(d, "phone"), field(d, "note")),
  );
}

export async function verifyAction(_: ActionResult | null, data: FormData) {
  return run(data, (rt, role, id) => verifyInstructions(rt, role, id));
}

export async function requestAction(_: ActionResult | null, data: FormData) {
  return run(data, (rt, role, id) => askForRelease(rt, role, id));
}

export async function approveAction(_: ActionResult | null, data: FormData) {
  return run(data, (rt, role, id) => approveAsActor(rt, role, id));
}

export async function authoriseAction(_: ActionResult | null, data: FormData) {
  return run(data, (rt, role, id) => authoriseRelease(rt, role, id));
}

export async function addCreditAction(_: ActionResult | null, data: FormData) {
  return run(data, (rt, role, id) => addCredit(rt, role, id));
}

export async function signOffAction(_: ActionResult | null, data: FormData) {
  return run(data, (rt, role, id) => signOff(rt, role, id));
}

/** Switches who the demo is acting as. It is remembered in a cookie for this browser. */
export async function switchActorAction(data: FormData): Promise<void> {
  assertActAsAllowed();
  (await cookies()).set(ACTOR_COOKIE, parseActingRole(field(data, "role")), {
    path: "/",
    sameSite: "lax",
    httpOnly: true,
  });
  refresh();
}
