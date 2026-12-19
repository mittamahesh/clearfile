import { createGeminiTransport, createLiveTransport } from "@clearfile/ai";
import type { Role, User } from "@clearfile/core";
import { createDemoTransport } from "./demo-recordings";
import { fileSummaries } from "./process-inbound";
import type { DemoRuntime } from "./runtime";
import { OutboxSender } from "./sender";
import type { WorkflowContext } from "./state";

/** Stands in when nobody of a role is in the office. It is never saved and cannot sign in. */
const vacant = (tenantId: string, role: Role): User => ({
  id: `user-vacant-${role}`,
  tenantId,
  name: "Nobody yet",
  role,
});

/**
 * What the web app works with for a live (saved) office: the same shape as the demo runtime, built
 * around a workspace that was loaded from the database. People come from the saved users, not from
 * the demo seed. AI is live when a key is set for the chosen provider (there are no recorded
 * answers to fall back on for real files), and otherwise nothing is read by a model.
 */
export function createLiveRuntime(
  ctx: WorkflowContext,
  options: { env?: Record<string, string | undefined> } = {},
): DemoRuntime {
  const env = options.env ?? {};
  const gemini = env.AI_PROVIDER === "gemini";
  const live = Boolean(gemini ? env.GEMINI_API_KEY : env.MODELGATE_API_KEY);
  const transport = live
    ? gemini
      ? createGeminiTransport({ env })
      : createLiveTransport({ env })
    : createDemoTransport(fileSummaries(ctx));
  const people = ctx.store.users.list(ctx.tenantId);
  const actAs = (role: Role): User =>
    people.find((person) => person.role === role) ?? vacant(ctx.tenantId, role);
  return {
    ctx,
    users: {
      processor: actAs("processor"),
      closer: actAs("closer"),
      manager: actAs("manager"),
      client: actAs("client"),
    },
    actAs,
    transport,
    mode: live ? "live" : "recorded",
    outbox: new OutboxSender(ctx.deps),
    workspace: "live",
  };
}
