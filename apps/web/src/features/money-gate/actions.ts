"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { ACTOR_COOKIE, type ActingRole, parseActingRole } from "../../lib/acting-user";
import { primeDemo } from "../../lib/demo-prime";
import { resolveFileId } from "../../lib/file-resolve";
import { getRuntime, resetRuntime } from "../../lib/runtime";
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

async function actingRole(): Promise<ActingRole> {
  return parseActingRole((await cookies()).get(ACTOR_COOKIE)?.value);
}

function refresh(): void {
  revalidatePath("/money");
  revalidatePath("/files/[id]/settlement", "page");
}

type Command = (
  rt: ReturnType<typeof getRuntime>,
  role: ActingRole,
  fileId: string,
  data: FormData,
) => ActionResult;

/** Looks up the file and the person acting, runs one command, and refreshes the screens. */
async function run(data: FormData, command: Command): Promise<ActionResult> {
  const rt = getRuntime();
  await primeDemo(rt);
  const fileId = resolveFileId(rt.ctx, field(data, "fileId"));
  if (fileId === null) return refused("That file could not be found.");
  const result = command(rt, await actingRole(), fileId, data);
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
  (await cookies()).set(ACTOR_COOKIE, parseActingRole(field(data, "role")), {
    path: "/",
    sameSite: "lax",
    httpOnly: true,
  });
  refresh();
}

/** Starts the demo workspace over from its seed. */
export async function resetDemoAction(): Promise<void> {
  resetRuntime();
  revalidatePath("/", "layout");
}
