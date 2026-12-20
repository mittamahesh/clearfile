"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { ACTOR_COOKIE, parseActingRole } from "../lib/acting-user";
import { getActor } from "../lib/actor";
import { assertActAsAllowed, requireSession, signedInEmail } from "../lib/auth/current";
import { INTAKE_TOO_BIG_MESSAGE, intakeSizeProblem } from "../lib/intake-limits";
import { isLiveMode } from "../lib/live-mode";
import {
  createMailProvider,
  MAIL_BROKEN_MESSAGE,
  MAIL_NOT_SET_UP_MESSAGE,
  readMailSetup,
} from "../lib/mail-config";
import { getWorkspace, resetRuntime } from "../lib/runtime";
import { sendFollowUp } from "../lib/send-follow-up";
import { parseTheme, THEME_COOKIE } from "../lib/theme";
import { withWorkspace } from "../lib/with-workspace";
import {
  type ActionResult,
  approveFollowUp,
  closeQueueItem,
  markFlagReviewed,
  readDocumentNow,
  readSampleContract,
  resolveFieldValue,
  runChasingNow,
  SAMPLE_CONTRACT,
  simulateInbound,
  startFileNow,
  verifyAudit,
} from "../lib/workspace/commands";
import { changeStateNow } from "../lib/workspace/file-state";
import { enterDetailsNow, type TypedState, typedFromForm } from "../lib/workspace/new-file";
import type { StartResult } from "../lib/workspace/new-file-read";
import { startFileFromText, startFileFromUpload } from "../lib/workspace/new-file-read";
import { uploadPdf } from "../lib/workspace/upload";

/** What a form shows after it ran: null before the first try. */
export type FormState = ActionResult | null;

const text = (data: FormData, key: string): string => {
  const value = data.get(key);
  return typeof value === "string" ? value : "";
};

/**
 * Runs one command as the person this browser is acting as, then refreshes every screen. In a live
 * workspace the change is saved with the rest of the office, or refused whole with a plain
 * sentence if someone else saved first.
 */
async function run(
  command: (
    rt: Awaited<ReturnType<typeof getWorkspace>>,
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
  // Nothing changed when the database could not be reached, and every screen would only fail to
  // draw again: leave the form on screen with its words, so they can send it again.
  if (!unreachable) revalidatePath("/", "layout");
  return result;
}

/** Like `run`, for a command that makes a file and says which one. */
async function runStart(
  command: (
    rt: Awaited<ReturnType<typeof getWorkspace>>,
    actor: Awaited<ReturnType<typeof getActor>>,
  ) => Promise<StartResult>,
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
  // Nothing changed when the database could not be reached, and every screen would only fail to
  // draw again: leave the form on screen with its words, so they can send it again.
  if (!unreachable) revalidatePath("/", "layout");
  return result;
}

/** Local demo only. With sign-in on this refuses, so nobody can become a different role. */
export async function setActAs(data: FormData): Promise<void> {
  assertActAsAllowed();
  (await cookies()).set(ACTOR_COOKIE, parseActingRole(text(data, "role")), {
    path: "/",
    sameSite: "lax",
    httpOnly: true,
  });
  revalidatePath("/", "layout");
}

/** A preference only: it changes colours, never what a person may do, so it needs no sign-in. */
export async function setTheme(data: FormData): Promise<void> {
  (await cookies()).set(THEME_COOKIE, parseTheme(text(data, "theme")), {
    path: "/",
    sameSite: "lax",
    maxAge: 60 * 60 * 24 * 365,
  });
  revalidatePath("/", "layout");
}

export async function closeItemAction(_: FormState, data: FormData): Promise<FormState> {
  return run((rt, actor) => closeQueueItem(rt, actor, text(data, "itemId"), text(data, "note")));
}

export async function markReviewedAction(_: FormState, data: FormData): Promise<FormState> {
  return run((rt, actor) => markFlagReviewed(rt, actor, text(data, "itemId"), text(data, "note")));
}

export async function resolveFieldAction(_: FormState, data: FormData): Promise<FormState> {
  return run((rt, actor) =>
    resolveFieldValue(rt, actor, {
      documentId: text(data, "documentId"),
      field: text(data, "field"),
      value: text(data, "value"),
      note: text(data, "note"),
    }),
  );
}

export async function readDocumentAction(_: FormState, data: FormData): Promise<FormState> {
  return run((rt, actor) => readDocumentNow(rt, actor, text(data, "documentId")));
}

export async function runChasingAction(_: FormState, data: FormData): Promise<FormState> {
  const fileId = text(data, "fileId");
  return run((rt, actor) => runChasingNow(rt, actor, fileId === "" ? undefined : fileId));
}

/**
 * Approves a follow-up. In a live office with mail set up this also sends it, once, through the
 * mail provider (lib/send-follow-up.ts); anywhere else it only records the decision, as it always
 * did, and says so.
 */
export async function approveFollowUpAction(_: FormState, data: FormData): Promise<FormState> {
  const draftId = text(data, "draftId");
  const setup = isLiveMode() ? readMailSetup(process.env) : ({ mode: "off" } as const);
  if (setup.mode === "on") return runSend(draftId, "approve");
  const cannotSend = setup.mode === "broken" ? MAIL_BROKEN_MESSAGE : undefined;
  return run((rt, actor) => approveFollowUp(rt, actor, draftId, cannotSend));
}

/** "Send" or "Try again" for a follow-up that a person already approved. */
export async function sendFollowUpAction(_: FormState, data: FormData): Promise<FormState> {
  return runSend(text(data, "draftId"), "retry");
}

async function runSend(draftId: string, mode: "approve" | "retry"): Promise<ActionResult> {
  await requireSession();
  const setup = isLiveMode() ? readMailSetup(process.env) : ({ mode: "off" } as const);
  if (setup.mode !== "on") {
    return {
      ok: false,
      message: setup.mode === "broken" ? MAIL_BROKEN_MESSAGE : MAIL_NOT_SET_UP_MESSAGE,
    };
  }
  const result = await sendFollowUp(
    {
      run: withWorkspace,
      actorOf: (rt) => getActor(rt),
      provider: createMailProvider(setup),
      route: setup.route,
    },
    draftId,
    mode,
  );
  revalidatePath("/", "layout");
  return result;
}

export async function simulateInboundAction(_: FormState, data: FormData): Promise<FormState> {
  return run((rt, actor) => simulateInbound(rt, actor, text(data, "emailId")));
}

/**
 * A person uploads a PDF on a file. The bytes stay in this request: they are read into memory,
 * checked and read, and never written anywhere (docs/decisions/0008-uploaded-documents.md).
 */
export async function uploadPdfAction(_: FormState, data: FormData): Promise<FormState> {
  // Sign-in is checked first, so a request with no session is turned away before its file is read.
  const person = await signedInEmail();
  const file = data.get("file");
  const chosen = file instanceof File ? file : null;
  const bytes = chosen === null ? new Uint8Array(0) : new Uint8Array(await chosen.arrayBuffer());
  return run((rt, actor) =>
    uploadPdf(rt, actor, {
      fileId: text(data, "fileId"),
      kind: text(data, "kind"),
      fileName: chosen?.name ?? "",
      bytes,
      person,
    }),
  );
}

export async function verifyAuditAction(): Promise<FormState> {
  return run((rt, actor) => verifyAudit(rt, actor));
}

export async function readSampleAction(): Promise<FormState> {
  const result = await run((rt, actor) => readSampleContract(rt, actor));
  if (result.ok) redirect(`/files/new?file=${SAMPLE_CONTRACT.fileId}`);
  return result;
}

/**
 * "Type the details": a person enters the deal themselves, so no AI is involved. With a `fileId`
 * it completes a file still at intake; without one it opens a new file and goes to it.
 */
export async function enterDetailsAction(_: TypedState, data: FormData): Promise<TypedState> {
  const fileId = text(data, "fileId");
  await requireSession();
  const typed = typedFromForm((key) => text(data, key));
  let unreachable = false;
  const result = await withWorkspace<NonNullable<TypedState>>(
    async (rt) =>
      enterDetailsNow(rt, await getActor(rt), typed, fileId === "" ? undefined : fileId),
    {
      onConflict: (message) => ({ ok: false, message, problems: {} }),
      onUnavailable: (message) => {
        unreachable = true;
        return { ok: false, message, problems: {} };
      },
    },
  );
  if (!unreachable) revalidatePath("/", "layout");
  if (result.ok && fileId === "" && result.fileId !== undefined) {
    redirect(`/files/new?file=${result.fileId}`);
  }
  return result;
}

/** "New file" from a PDF: the contract is read, and a new file is made from what it proves. */
export async function readUploadedContractAction(data: FormData): Promise<FormState> {
  const person = await signedInEmail();
  const file = data.get("file");
  const chosen = file instanceof File ? file : null;
  // Checked before the bytes are read, so an oversized body never costs memory or a model call.
  const tooBig = chosen === null ? null : intakeSizeProblem(chosen.size);
  if (tooBig !== null) return { ok: false, message: INTAKE_TOO_BIG_MESSAGE };
  const bytes = chosen === null ? new Uint8Array(0) : new Uint8Array(await chosen.arrayBuffer());
  const result = await runStart((rt, actor) =>
    startFileFromUpload(rt, actor, { fileName: chosen?.name ?? "", bytes, person }),
  );
  if (result.ok && result.fileId !== undefined) redirect(`/files/new?file=${result.fileId}`);
  return result;
}

/** "New file" from pasted contract text. */
export async function readPastedContractAction(data: FormData): Promise<FormState> {
  const person = await signedInEmail();
  const result = await runStart((rt, actor) =>
    startFileFromText(rt, actor, { text: text(data, "text"), person }),
  );
  if (result.ok && result.fileId !== undefined) redirect(`/files/new?file=${result.fileId}`);
  return result;
}

/** A person sets the state of a file that is still at intake. */
export async function changeStateAction(_: FormState, data: FormData): Promise<FormState> {
  return run((rt, actor) => changeStateNow(rt, actor, text(data, "fileId"), text(data, "state")));
}

export async function startFileAction(_: FormState, data: FormData): Promise<FormState> {
  const fileId = text(data, "fileId");
  const result = await run((rt, actor) => startFileNow(rt, actor, fileId));
  if (result.ok) redirect(`/files/${fileId}`);
  return result;
}

/** Throws away every change made in this session and plays the morning again from the seed. */
export async function resetDemoAction(): Promise<FormState> {
  if (isLiveMode())
    return { ok: false, message: "There is no demo to start over in a live workspace." };
  const session = await requireSession();
  if (session !== null && session.role !== "manager") {
    return { ok: false, message: "Only a manager can start the demo over while sign-in is on." };
  }
  resetRuntime();
  await getWorkspace();
  revalidatePath("/", "layout");
  return { ok: true, message: "The demo is back to the start of the morning." };
}
